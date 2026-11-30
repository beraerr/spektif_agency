import { setGlobalOptions } from "firebase-functions";
import { onRequest } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import * as admin from "firebase-admin";
import { getFirestore, FieldValue, Timestamp } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { Request, Response } from "express";

// Initialize Firebase Admin.
// The project ID comes from the runtime: the emulator sets GCLOUD_PROJECT from
// the --project flag, and Cloud Functions provides it in production.
admin.initializeApp();

const isEmulator = process.env.FUNCTIONS_EMULATOR === 'true';
// Always use the default Firestore database.
const db = getFirestore(admin.app());
const storage = getStorage(admin.app());
console.log(isEmulator ? "🔥 DEV MODE: Using Firebase Emulators" : "🔥 PROD MODE: Using Firebase");

// Set global options for cost control and region
setGlobalOptions({ 
  maxInstances: 10,
  region: 'europe-west4'
});

// CORS middleware - Use the cors package that was working before
const cors = require('cors')({ origin: true });

// ============================================================================
// SHARED HELPERS
// ============================================================================

/** Error that carries the HTTP status the endpoint should answer with. */
class HttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

/** Sends the right response for an error thrown inside an endpoint handler. */
function respondWithError(res: Response, context: string, error: unknown) {
  if (error instanceof HttpError) {
    return res.status(error.status).json({ error: error.message });
  }
  logger.error(`${context} error:`, error);
  return res.status(500).json({ error: 'Internal server error' });
}

/**
 * Normalizes a due date coming from a request into a Firestore Timestamp.
 * undefined = field not sent, null/'' = clear the due date.
 */
function parseDueDate(value: unknown): Timestamp | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value === 'string' || value instanceof Date) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) {
      return Timestamp.fromDate(date);
    }
  }
  throw new HttpError(400, 'dueDate must be a valid ISO date string or null');
}

/** Converts a stored card into its API shape (dueDate as ISO string). */
function serializeCard(id: string, data: FirebaseFirestore.DocumentData) {
  const { dueDate, ...rest } = data;
  let isoDueDate: string | null = null;
  if (dueDate instanceof Timestamp) {
    isoDueDate = dueDate.toDate().toISOString();
  } else if (dueDate !== null && dueDate !== undefined) {
    logger.warn(`Card ${id} has a dueDate that is not a Timestamp; ignoring it`);
  }
  return { id, ...rest, dueDate: isoDueDate, memberIds: data.memberIds || [] };
}

/** Finds a card; uses the direct path when boardId is known, scans boards otherwise. */
async function locateCard(cardId: string, boardId?: string) {
  if (boardId) {
    const cardDoc = await db.collection('boards').doc(boardId).collection('cards').doc(cardId).get();
    return cardDoc.exists ? { ref: cardDoc.ref, boardId } : null;
  }
  const boardsSnapshot = await db.collection('boards').get();
  for (const boardDoc of boardsSnapshot.docs) {
    const cardDoc = await boardDoc.ref.collection('cards').doc(cardId).get();
    if (cardDoc.exists) {
      return { ref: cardDoc.ref, boardId: boardDoc.id };
    }
  }
  return null;
}

const DONE_LIST_TITLES = ['tamamlandı', 'tamamlandi', 'done', 'completed', 'ukończone'];

/** A list counts as "done" when flagged isDone, or when its title is a known done name. */
function isDoneList(list: FirebaseFirestore.DocumentData | undefined): boolean {
  if (!list) return false;
  if (list.isDone === true) return true;
  return DONE_LIST_TITLES.includes(String(list.title || '').trim().toLowerCase());
}

const NON_CLIENT_ROLES = ['admin', 'employee', 'accountant'];

function normalizeRole(role: unknown): string {
  return String(role || '').toLowerCase().trim();
}

/** Loads a user and verifies it belongs to the given organization. */
async function requireOrgUser(userId: string, organizationId: string) {
  const userDoc = await db.collection('users').doc(userId).get();
  if (!userDoc.exists) {
    throw new HttpError(400, 'User not found');
  }
  const user = userDoc.data() as FirebaseFirestore.DocumentData;
  if (user.organizationId !== organizationId) {
    throw new HttpError(400, 'User does not belong to this organization');
  }
  const result: FirebaseFirestore.DocumentData = { ...user, id: userDoc.id };
  return result;
}

/** Resolves board and list titles for a set of cards (one read per board / list). */
async function loadBoardAndListContext(cardDocs: FirebaseFirestore.QueryDocumentSnapshot[]) {
  const boardIds = Array.from(new Set(cardDocs.map(doc => doc.ref.parent.parent?.id as string)));
  const boards = new Map<string, FirebaseFirestore.DocumentData>();
  const lists = new Map<string, FirebaseFirestore.DocumentData>();

  const listRefs = Array.from(new Set(cardDocs.map(doc => `${doc.ref.parent.parent?.id}/${doc.data().listId}`)));
  const [boardDocs, listDocs] = await Promise.all([
    boardIds.length ? db.getAll(...boardIds.map(id => db.collection('boards').doc(id))) : Promise.resolve([]),
    listRefs.length
      ? db.getAll(...listRefs.map(key => {
          const [boardId, listId] = key.split('/');
          return db.collection('boards').doc(boardId).collection('lists').doc(listId);
        }))
      : Promise.resolve([])
  ]);
  boardDocs.forEach(doc => { if (doc.exists) boards.set(doc.id, doc.data() as FirebaseFirestore.DocumentData); });
  listDocs.forEach(doc => {
    if (doc.exists) lists.set(`${doc.ref.parent.parent?.id}/${doc.id}`, doc.data() as FirebaseFirestore.DocumentData);
  });
  return { boards, lists };
}

// ============================================================================
// AUTHENTICATION ENDPOINTS
// ============================================================================

export const login = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { email, password } = req.body;

      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
      }

      // Look the user up in Firestore
      const userDoc = await db.collection('users').where('email', '==', email).get();
      
      if (userDoc.empty) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      const user = userDoc.docs[0].data();
      
      // Simple password check (in production, use proper hashing)
      if (user.password !== password) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      // Generate a simple token
      const token = `firebase-token-${Date.now()}`;
      
      return res.json({
        token,
        user: {
          id: userDoc.docs[0].id,
          name: user.name,
          surname: user.surname || '',
          email: user.email,
          role: user.role,
          position: user.position || '',
          company: user.company || '',
          organizationId: user.organizationId,
          backendToken: token
        }
      });
    } catch (error) {
      logger.error('Login error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

// ============================================================================
// BOARDS ENDPOINTS
// ============================================================================

export const getBoard = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
    return cors(req, res, async () => {
      try {
        const { boardId } = req.query;

        if (!boardId) {
          return res.status(400).json({ error: 'Board ID is required' });
        }

        // Get board data and all related data in parallel
        const [boardDoc, listsSnapshot, cardsSnapshot] = await Promise.all([
          db.collection('boards').doc(boardId as string).get(),
          db.collection('boards')
            .doc(boardId as string)
            .collection('lists')
            .orderBy('position', 'asc')
            .get(),
          db.collection('boards')
            .doc(boardId as string)
            .collection('cards')
            .get()
        ]);
        
        if (!boardDoc.exists) {
          return res.status(404).json({ error: 'Board not found' });
        }

        const boardData = boardDoc.data();
        
        // Group cards by listId for efficient processing
        const cardsByListId = new Map();
        cardsSnapshot.docs.forEach(cardDoc => {
          const cardData = cardDoc.data();
          const listId = cardData.listId;
          if (!cardsByListId.has(listId)) {
            cardsByListId.set(listId, []);
          }
          cardsByListId.get(listId).push(serializeCard(cardDoc.id, cardData));
        });

        // Sort cards by position
        cardsByListId.forEach(cards => {
          cards.sort((a: any, b: any) => (a.position || 0) - (b.position || 0));
        });

        // Build lists with their cards
        const lists = listsSnapshot.docs.map(listDoc => {
          const listData = listDoc.data();
          const cards = cardsByListId.get(listDoc.id) || [];
          
          return {
            id: listDoc.id,
            ...listData,
            cards
          };
        });

        return res.json({
          id: boardDoc.id,
          ...boardData,
          lists
        });
      } catch (error) {
        console.error('Get board error:', error);
        return res.status(500).json({ error: 'Internal server error' });
      }
    });
  }
);

export const getBoards = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { userId, role, clientId } = req.query;

      if (!userId) {
        return res.status(400).json({ error: 'User ID is required' });
      }

      let boardsSnapshot;

      // Filter based on role
      if (role === 'client' && clientId) {
        // Clients can see boards assigned to them via clientId OR boards where they are members
        // Get boards where clientId matches
        const clientIdBoardsSnapshot = await db.collection('boards')
          .where('clientId', '==', clientId)
          .get();
        
        // Get boards where client is a member
        const memberBoardsSnapshot = await db.collection('boards')
          .where('members', 'array-contains', clientId)
          .get();
        
        // Combine and deduplicate
        const allBoardDocs = new Map();
        clientIdBoardsSnapshot.docs.forEach(doc => {
          allBoardDocs.set(doc.id, doc);
        });
        memberBoardsSnapshot.docs.forEach(doc => {
          allBoardDocs.set(doc.id, doc);
        });
        
        // Convert to array and sort
        boardsSnapshot = {
          docs: Array.from(allBoardDocs.values()).sort((a, b) => {
            const aTime = a.data()?.createdAt?.seconds || 0;
            const bTime = b.data()?.createdAt?.seconds || 0;
            return bTime - aTime;
          }).slice(0, 50)
        } as any;
      } else if (role === 'employee') {
        // Employees can see boards they are members of OR boards assigned via assignedBoards
        // Get user's assignedBoards first
        const userDoc = await db.collection('users').doc(userId as string).get();
        const userData = userDoc.data();
        const assignedBoardIds = userData?.assignedBoards || [];
        
        // Get boards where user is a member
        const memberBoardsSnapshot = await db.collection('boards')
          .where('members', 'array-contains', userId)
          .get();
        
        // Get boards from assignedBoards
        const assignedBoardPromises = assignedBoardIds.map((boardId: string) => 
          db.collection('boards').doc(boardId).get()
        );
        const assignedBoardDocs = await Promise.all(assignedBoardPromises);
        
        // Combine and deduplicate
        const allBoardDocs = new Map();
        memberBoardsSnapshot.docs.forEach(doc => {
          allBoardDocs.set(doc.id, doc);
        });
        assignedBoardDocs.forEach(doc => {
          if (doc.exists) {
            allBoardDocs.set(doc.id, doc);
          }
        });
        
        // Convert to array and sort
        boardsSnapshot = {
          docs: Array.from(allBoardDocs.values()).sort((a, b) => {
            const aTime = a.data()?.createdAt?.seconds || 0;
            const bTime = b.data()?.createdAt?.seconds || 0;
            return bTime - aTime;
          }).slice(0, 50)
        } as any;
      } else {
        // Admin can see all boards (or boards they are members of)
        boardsSnapshot = await db.collection('boards')
          .where('members', 'array-contains', userId)
          .orderBy('createdAt', 'desc')
          .limit(50)
          .get();
      }

      const boards = [];
      
      // Use Promise.all for parallel processing
      const boardPromises = boardsSnapshot.docs.map(async (doc) => {
        const boardData = doc.data();
        
        // Get lists and cards in parallel
        const [listsSnapshot, cardsSnapshot] = await Promise.all([
          db.collection('boards')
            .doc(doc.id)
            .collection('lists')
            .orderBy('position', 'asc')
            .get(),
          db.collection('boards')
            .doc(doc.id)
            .collection('cards')
            .get()
        ]);

        // Group cards by listId for efficient processing
        const cardsByListId = new Map();
        cardsSnapshot.docs.forEach(cardDoc => {
          const cardData = cardDoc.data();
          const listId = cardData.listId;
          if (!cardsByListId.has(listId)) {
            cardsByListId.set(listId, []);
          }
          cardsByListId.get(listId).push(serializeCard(cardDoc.id, cardData));
        });

        // Sort cards by position
        cardsByListId.forEach(cards => {
          cards.sort((a: any, b: any) => (a.position || 0) - (b.position || 0));
        });

        // Build lists with their cards
        const lists = listsSnapshot.docs.map(listDoc => {
          const listData = listDoc.data();
          const cards = cardsByListId.get(listDoc.id) || [];
          
          return {
            id: listDoc.id,
            ...listData,
            cards
          };
        });

        return {
          id: doc.id,
          ...boardData,
          lists
        };
      });

      const boardsResult = await Promise.all(boardPromises);
      
      // Filter out deleted boards
      const activeBoards = boardsResult.filter((board: any) => !board.deleted);
      
      // Sort boards: pinned first, then by creation date
      activeBoards.sort((a: any, b: any) => {
        if (a.pinned && !b.pinned) return -1;
        if (!a.pinned && b.pinned) return 1;
        const aTime = a.createdAt?.seconds || 0;
        const bTime = b.createdAt?.seconds || 0;
        return bTime - aTime; // Newest first
      });
      
      return res.json(activeBoards);
    } catch (error) {
      logger.error('Get boards error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

export const createBoard = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { title, description, organizationId, userId, color } = req.body;

      if (!title || !userId) {
        return res.status(400).json({ error: 'Title and user ID are required' });
      }

      const boardData = {
        title,
        description: description || '',
        organizationId: organizationId || '',
        color: color || '#3B82F6',
        members: [userId],
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      };

      const docRef = await db.collection('boards').add(boardData);

      return res.json({
        id: docRef.id,
        ...boardData
      });
    } catch (error) {
      logger.error('Create board error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

export const updateBoard = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { id, ...updateData } = req.body;

      if (!id) {
        return res.status(400).json({ error: 'Board ID is required' });
      }

      // If deleted flag is set, delete the board and all its nested collections
      if (updateData.deleted) {
        const boardRef = db.collection('boards').doc(id);
        
        try {
          // Delete all cards (cards are directly under board)
          const cardsSnapshot = await boardRef.collection('cards').get();
          const cardDeletePromises = cardsSnapshot.docs.map(cardDoc => cardDoc.ref.delete());
          await Promise.all(cardDeletePromises);
          
          // Delete all lists
          const listsSnapshot = await boardRef.collection('lists').get();
          const listDeletePromises = listsSnapshot.docs.map(listDoc => listDoc.ref.delete());
          await Promise.all(listDeletePromises);
          
          // Finally delete the board document
          await boardRef.delete();
          
          logger.info(`Board ${id} and all nested data deleted successfully`);
          return res.json({ success: true, message: 'Board and all nested data deleted' });
        } catch (error) {
          logger.error(`Error deleting board ${id}:`, error);
          return res.status(500).json({ error: 'Failed to delete board and nested data' });
        }
      }

      await db.collection('boards').doc(id).update({
        ...updateData,
        updatedAt: FieldValue.serverTimestamp()
      });

      const updatedDoc = await db.collection('boards').doc(id).get();
      
      return res.json({
        id: updatedDoc.id,
        ...updatedDoc.data()
      });
    } catch (error) {
      logger.error('Update board error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

// ============================================================================
// LISTS ENDPOINTS
// ============================================================================

export const createList = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { boardId, title, position } = req.body;

      if (!boardId || !title) {
        return res.status(400).json({ error: 'Board ID and title are required' });
      }

      const now = new Date().toISOString();
      const listData = {
        title,
        position: position || 0,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      };

      const docRef = await db.collection('boards')
        .doc(boardId)
        .collection('lists')
        .add(listData);

      return res.json({
        id: docRef.id,
        title,
        position: position || 0,
        cards: [],
        createdAt: now,
        updatedAt: now
      });
    } catch (error) {
      logger.error('Create list error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

export const updateList = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { id: listId, ...updateData } = req.body;

      if (!listId) {
        return res.status(400).json({ error: 'List ID is required' });
      }

      // Find the list by searching all boards
      const boardsSnapshot = await db.collection('boards').get();
      let listRef = null;
      
      for (const boardDoc of boardsSnapshot.docs) {
        const listDoc = await boardDoc.ref.collection('lists').doc(listId).get();
        if (listDoc.exists) {
          listRef = listDoc.ref;
          break;
        }
      }

      if (!listRef) {
        return res.status(404).json({ error: 'List not found' });
      }
      await listRef.update({
        ...updateData,
        updatedAt: FieldValue.serverTimestamp()
      });

      const updatedDoc = await listRef.get();

      return res.json({
        id: updatedDoc.id,
        ...updatedDoc.data()
      });
    } catch (error) {
      logger.error('Update list error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

// ============================================================================
// CARDS ENDPOINTS
// ============================================================================

export const createCard = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { boardId, listId, title, description, dueDate, position } = req.body;

      if (!boardId || !listId || !title) {
        return res.status(400).json({ error: 'Board ID, List ID, and title are required' });
      }

      const boardDoc = await db.collection('boards').doc(boardId).get();
      if (!boardDoc.exists) {
        throw new HttpError(404, 'Board not found');
      }

      const cardData = {
        title,
        description: description || '',
        dueDate: parseDueDate(dueDate) ?? null,
        listId,
        boardId,
        organizationId: boardDoc.data()?.organizationId || '',
        position: position || 0,
        memberIds: [] as string[],
        labels: [],
        attachments: [],
        comments: [],
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      };

      const docRef = await db.collection('boards')
        .doc(boardId)
        .collection('cards')
        .add(cardData);

      const created = await docRef.get();
      return res.json(serializeCard(docRef.id, created.data() as FirebaseFirestore.DocumentData));
    } catch (error) {
      return respondWithError(res, 'Create card', error);
    }
  });
});

export const updateCard = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { id: cardId, boardId: requestedBoardId, ...updateData } = req.body;

      if (!cardId) {
        return res.status(400).json({ error: 'Card ID is required' });
      }

      const located = await locateCard(cardId, requestedBoardId);
      if (!located) {
        return res.status(404).json({ error: 'Card not found' });
      }

      // Membership is managed only through addCardMember / removeCardMember,
      // and the denormalized ids are never client-writable.
      const {
        members: _legacyMembers,
        memberIds: _memberIds,
        _memberIds: _legacyMemberIds,
        organizationId: _organizationId,
        ...writableData
      } = updateData;

      const dueDate = parseDueDate(writableData.dueDate);
      const changes: Record<string, unknown> = { ...writableData };
      if (dueDate !== undefined) {
        changes.dueDate = dueDate;
      }

      await located.ref.update({
        ...changes,
        updatedAt: FieldValue.serverTimestamp()
      });

      const updatedDoc = await located.ref.get();
      return res.json(serializeCard(updatedDoc.id, updatedDoc.data() as FirebaseFirestore.DocumentData));
    } catch (error) {
      return respondWithError(res, 'Update card', error);
    }
  });
});

// ============================================================================
// FILE UPLOAD ENDPOINTS
// ============================================================================

export const uploadFile = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { boardId, cardId, fileName, fileType, fileData } = req.body;

      if (!boardId || !fileName || !fileData) {
        return res.status(400).json({ error: 'Board ID, file name, and file data are required' });
      }

      // Convert base64 to buffer
      const fileBuffer = Buffer.from(fileData, 'base64');
      
      // Upload to Firebase Storage
      const bucket = storage.bucket();
      const filePath = `boards/${boardId}/cards/${cardId || 'general'}/${fileName}`;
      const file = bucket.file(filePath);

      await file.save(fileBuffer, {
        metadata: {
          contentType: fileType || 'application/octet-stream'
        }
      });

      // Get download URL - use public URL for emulator, signed URL for production
      let url: string;
      if (process.env.FUNCTIONS_EMULATOR === 'true') {
        // In emulator, use a direct storage URL
        url = `http://localhost:9199/v0/b/${bucket.name}/o/${encodeURIComponent(filePath)}?alt=media`;
      } else {
        const [signedUrl] = await file.getSignedUrl({
          action: 'read',
          expires: '03-01-2500'
        });
        url = signedUrl;
      }

      // Save file metadata to Firestore
      const fileDoc = await db.collection('files').add({
        fileName,
        originalName: fileName,
        url,
        size: fileBuffer.length,
        mimeType: fileType || 'application/octet-stream',
        boardId,
        cardId: cardId || null,
        uploadedAt: FieldValue.serverTimestamp()
      });

      return res.json({
        id: fileDoc.id,
        fileName,
        url,
        size: fileBuffer.length,
        mimeType: fileType || 'application/octet-stream'
      });
    } catch (error) {
      logger.error('Upload file error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

// ============================================================================
// CARDS ENDPOINTS
// ============================================================================

export const getCards = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { listId, boardId, userId } = req.query;

      if (boardId) {
        // Get all cards for a board
        const cardsSnapshot = await db.collection('boards')
          .doc(boardId as string)
          .collection('cards')
          .get();

        const cards = cardsSnapshot.docs.map((doc) => serializeCard(doc.id, doc.data()));

        return res.json(cards);
      } else if (listId) {
        // Get cards for a specific list - need to find boardId first
        // This is complex, so we'll require boardId for now
        return res.status(400).json({ error: 'Board ID is required when filtering by list ID' });
      } else {
        return res.status(400).json({ error: 'Board ID is required' });
      }
    } catch (error) {
      logger.error('Get cards error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

// ============================================================================
// COMMENTS ENDPOINTS
// ============================================================================

export const createComment = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { cardId, boardId, text, authorId, authorName } = req.body;

      if (!cardId || !boardId || !text || !authorId || !authorName) {
        return res.status(400).json({ error: 'Card ID, Board ID, text, author ID, and author name are required' });
      }

      // Find the card in the board
      const cardRef = db.collection('boards')
        .doc(boardId)
        .collection('cards')
        .doc(cardId);
      
      const cardDoc = await cardRef.get();
      
      if (!cardDoc.exists) {
        return res.status(404).json({ error: 'Card not found' });
      }

      // Create comment document
      const commentData = {
        cardId,
        boardId,
        authorId,
        text,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        author: {
          id: authorId,
          name: authorName
        }
      };

      const commentRef = await db.collection('boards')
        .doc(boardId)
        .collection('cards')
        .doc(cardId)
        .collection('comments')
        .add(commentData);

      // Update card's updatedAt timestamp
      await cardRef.update({
        updatedAt: FieldValue.serverTimestamp()
      });

      const commentDoc = await commentRef.get();
      const commentDataWithId = commentDoc.data();
      
      // Convert timestamp to ISO string for response
      const createdAt = commentDataWithId?.createdAt 
        ? (commentDataWithId.createdAt as any).toDate().toISOString()
        : new Date().toISOString();
      const updatedAt = commentDataWithId?.updatedAt
        ? (commentDataWithId.updatedAt as any).toDate().toISOString()
        : new Date().toISOString();

      return res.json({
        id: commentRef.id,
        cardId,
        authorId,
        text,
        createdAt,
        updatedAt,
        author: {
          id: authorId,
          name: authorName
        }
      });
    } catch (error) {
      logger.error('Create comment error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

export const getComments = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { cardId, boardId } = req.query;

      if (!cardId || !boardId) {
        return res.status(400).json({ error: 'Card ID and Board ID are required' });
      }

      // Get all comments for the card
      const commentsSnapshot = await db.collection('boards')
        .doc(boardId as string)
        .collection('cards')
        .doc(cardId as string)
        .collection('comments')
        .orderBy('createdAt', 'asc')
        .get();

      const comments = commentsSnapshot.docs.map((doc: any) => {
        const data = doc.data();
        const createdAt = data.createdAt 
          ? (data.createdAt as any).toDate().toISOString()
          : new Date().toISOString();
        const updatedAt = data.updatedAt
          ? (data.updatedAt as any).toDate().toISOString()
          : new Date().toISOString();

        return {
          id: doc.id,
          cardId: data.cardId,
          authorId: data.authorId,
          text: data.text,
          createdAt,
          updatedAt,
          author: data.author || {
            id: data.authorId,
            name: data.authorName || 'Unknown'
          }
        };
      });

      return res.json(comments);
    } catch (error) {
      logger.error('Get comments error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

export const deleteComment = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { commentId, cardId, boardId } = req.body;

      if (!commentId || !cardId || !boardId) {
        return res.status(400).json({ error: 'Comment ID, Card ID, and Board ID are required' });
      }

      // Delete comment
      await db.collection('boards')
        .doc(boardId)
        .collection('cards')
        .doc(cardId)
        .collection('comments')
        .doc(commentId)
        .delete();

      // Update card's updatedAt timestamp
      await db.collection('boards')
        .doc(boardId)
        .collection('cards')
        .doc(cardId)
        .update({
          updatedAt: FieldValue.serverTimestamp()
        });

      return res.json({ success: true, message: 'Comment deleted successfully' });
    } catch (error) {
      logger.error('Delete comment error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

// ============================================================================
// ORGANIZATIONS ENDPOINTS
// ============================================================================

export const getOrganizations = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { userId } = req.query;

      if (!userId) {
        return res.status(400).json({ error: 'User ID is required' });
      }

      const orgsSnapshot = await db.collection('organizations')
        .where('members', 'array-contains', userId)
        .get();

      const organizations = orgsSnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));

      return res.json(organizations);
    } catch (error) {
      logger.error('Get organizations error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

export const getEmployees = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { organizationId } = req.query;

      if (!organizationId) {
        return res.status(400).json({ error: 'Organization ID is required' });
      }

      // Get all users from organization
      const usersSnapshot = await db.collection('users')
        .where('organizationId', '==', organizationId)
        .get();

      // STRICT FILTER: Only return employees, accountants, admins - ABSOLUTELY NO CLIENTS
      const employees = usersSnapshot.docs
        .map(doc => {
          const data = doc.data();
          return {
            id: doc.id,
            ...data
          };
        })
        .filter((user: any) => {
          const role = String(user.role || '').toLowerCase().trim();
          // STRICTLY EXCLUDE clients
          if (role === 'client') {
            logger.info(`Filtered out client user: ${user.id} with role: ${role}`);
            return false;
          }
          // Only include: employee, accountant, admin
          const allowedRoles = ['employee', 'accountant', 'admin'];
          const isAllowed = allowedRoles.includes(role);
          if (!isAllowed) {
            logger.info(`Filtered out user: ${user.id} with role: ${role} (not in allowed roles)`);
          }
          return isAllowed;
        });
      
      logger.info(`getEmployees: Returning ${employees.length} employees (filtered from ${usersSnapshot.docs.length} total users)`);

      return res.json(employees);
    } catch (error) {
      logger.error('Get employees error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

export const createEmployee = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { organizationId, email, name, surname, position, phone, role, password } = req.body;

      if (!organizationId || !email || !name || !surname) {
        return res.status(400).json({ error: 'Missing required fields' });
      }

      // Generate a random password if not provided
      const generatedPassword = password || `emp${Math.random().toString(36).substring(2, 8)}`;

      const employeeData = {
        email,
        name,
        surname,
        password: generatedPassword,
        position: position || '',
        phone: phone || '',
        role: role || 'employee',
        organizationId,
        createdAt: new Date(),
        updatedAt: new Date()
      };

      const employeeRef = await db.collection('users').add(employeeData);

      return res.json({
        id: employeeRef.id,
        tempPassword: generatedPassword, // Return password so admin can share it
        ...employeeData
      });
    } catch (error) {
      logger.error('Create employee error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

export const updateEmployee = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { id, ...updateData } = req.body;
      
      if (!id) {
        return res.status(400).json({ error: 'Employee ID is required' });
      }

      const employeeRef = db.collection('users').doc(id);
      await employeeRef.update({
        ...updateData,
        updatedAt: new Date()
      });

      logger.info(`Employee ${id} updated successfully`);
      return res.json({ success: true, message: 'Employee updated successfully' });
    } catch (error) {
      logger.error('Error updating employee:', error);
      return res.status(500).json({ error: 'Failed to update employee' });
    }
  });
});

export const deleteEmployee = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { id, organizationId } = req.body;
      
      logger.info(`Delete employee request:`, { id, organizationId, method: req.method });
      
      if (!id) {
        logger.warn('Employee ID is missing in delete request');
        return res.status(400).json({ error: 'Employee ID is required' });
      }

      // Check if employee exists before deleting
      const employeeRef = db.collection('users').doc(id);
      const employeeDoc = await employeeRef.get();
      
      if (!employeeDoc.exists) {
        logger.warn(`Employee ${id} not found in users collection`);
        return res.status(404).json({ error: 'Employee not found' });
      }

      const employeeData = employeeDoc.data();
      // Make sure we're not deleting a client
      if (employeeData?.role?.toLowerCase() === 'client') {
        logger.warn(`Attempted to delete client ${id} using deleteEmployee endpoint`);
        return res.status(400).json({ error: 'Cannot delete client using deleteEmployee endpoint. Use deleteClient instead.' });
      }

      // Delete from users collection
      await employeeRef.delete();

      logger.info(`Employee ${id} deleted successfully`);
      return res.status(200).json({ success: true, message: 'Employee deleted successfully' });
    } catch (error: any) {
      logger.error('Error deleting employee:', error);
      const errorMessage = error?.message || 'Failed to delete employee';
      return res.status(500).json({ error: errorMessage });
    }
  });
});

// ============================================================================
// CLIENT MANAGEMENT
// ============================================================================

export const getClients = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { organizationId } = req.query;
      
      if (!organizationId) {
        return res.status(400).json({ error: 'organizationId is required' });
      }

      const clientsSnapshot = await db.collection('clients')
        .where('organizationId', '==', organizationId)
        .get();

      // Filter out deleted clients in memory
      const clients = clientsSnapshot.docs
        .map(doc => ({ id: doc.id, ...doc.data() }))
        .filter((client: any) => !client.deleted);

      return res.json(clients);
    } catch (error) {
      console.error('Error fetching clients:', error);
      return res.status(500).json({ error: 'Failed to fetch clients' });
    }
  });
});

export const createClient = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { organizationId, name, email, phone, company, address, notes, password } = req.body;
      
      if (!organizationId || !name || !email) {
        return res.status(400).json({ error: 'organizationId, name, and email are required' });
      }

      // Generate a random password if not provided
      const generatedPassword = password || `client${Math.random().toString(36).substring(2, 8)}`;

      const clientData = {
        organizationId,
        name,
        email,
        password: generatedPassword,
        phone: phone || '',
        company: company || name,
        address: address || '',
        notes: notes || '',
        role: 'client',
        status: 'Aktif',
        projects: 0,
        lastProject: 'Henuz proje yok',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        deleted: false
      };

      const docRef = await db.collection('clients').add(clientData);
      
      // Also add to users collection for login
      await db.collection('users').doc(docRef.id).set(clientData);
      
      return res.status(201).json({
        id: docRef.id,
        tempPassword: generatedPassword, // Return password so admin can share it
        ...clientData
      });
    } catch (error) {
      console.error('Error creating client:', error);
      return res.status(500).json({ error: 'Failed to create client' });
    }
  });
});

export const updateClient = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { id, ...updateData } = req.body;
      
      if (!id) {
        return res.status(400).json({ error: 'Client ID is required' });
      }

      const clientRef = db.collection('clients').doc(id);
      await clientRef.update({
        ...updateData,
        updatedAt: new Date().toISOString()
      });

      // Also update in users collection if exists
      const userRef = db.collection('users').doc(id);
      const userDoc = await userRef.get();
      if (userDoc.exists) {
        await userRef.update({
          ...updateData,
          updatedAt: new Date().toISOString()
        });
      }

      return res.json({ success: true, message: 'Client updated successfully' });
    } catch (error) {
      console.error('Error updating client:', error);
      return res.status(500).json({ error: 'Failed to update client' });
    }
  });
});

export const deleteClient = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { id, organizationId } = req.body;
      
      logger.info(`Delete client request:`, { id, organizationId, method: req.method });
      
      if (!id) {
        logger.warn('Client ID is missing in delete request');
        return res.status(400).json({ error: 'Client ID is required' });
      }

      // Check if client exists before deleting
      const clientRef = db.collection('clients').doc(id);
      const clientDoc = await clientRef.get();
      
      if (!clientDoc.exists) {
        logger.warn(`Client ${id} not found in clients collection`);
        // Still try to delete from users collection
        const userRef = db.collection('users').doc(id);
        const userDoc = await userRef.get();
        if (userDoc.exists) {
          await userRef.delete();
          logger.info(`Client ${id} deleted from users collection only`);
          return res.status(200).json({ success: true, message: 'Client deleted from users collection' });
        }
        return res.status(404).json({ error: 'Client not found' });
      }

      // Delete from clients collection
      await clientRef.delete();
      logger.info(`Client ${id} deleted from clients collection`);

      // Also delete from users collection if exists
      const userRef = db.collection('users').doc(id);
      const userDoc = await userRef.get();
      if (userDoc.exists) {
        await userRef.delete();
        logger.info(`Client ${id} deleted from users collection`);
      }

      logger.info(`Client ${id} deleted successfully`);
      return res.status(200).json({ success: true, message: 'Client deleted successfully' });
    } catch (error: any) {
      logger.error('Error deleting client:', error);
      const errorMessage = error?.message || 'Failed to delete client';
      return res.status(500).json({ error: errorMessage });
    }
  });
});

// HEALTH CHECK
// ============================================================================

export const health = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    return res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      service: 'spektif-agency-firebase-functions'
    });
  });
});

export const testFirestore = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      console.log('Testing Firestore connection...');
      console.log('Database instance configured');
      
      // Try to create a test document first
      await db.collection('test').doc('connection').set({
        timestamp: new Date(),
        status: 'connected'
      });
      
      const testDoc = await db.collection('test').doc('connection').get();
      console.log('✅ Firestore connection successful');
      
      return res.json({
        success: true,
        message: 'Firestore connection successful',
        exists: testDoc.exists,
        data: testDoc.data(),
        projectId: admin.app().options.projectId ?? process.env.GCLOUD_PROJECT,
        databaseId: '(default)'
      });
    } catch (error) {
      console.error('❌ Firestore connection failed:', error);
      return res.status(500).json({
        success: false,
        error: 'Firestore connection failed',
        details: error.message,
        projectId: admin.app().options.projectId ?? process.env.GCLOUD_PROJECT,
        databaseId: '(default)'
      });
    }
  });
});

// ============================================================================
// SEED DATABASE
// ============================================================================

export const seedDatabase = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      console.log('🌱 Starting database seeding...');

      // Test basic connection first
      console.log('Testing Firestore connection...');
      const testDoc = await db.collection('test').doc('connection').get();
      console.log('✅ Firestore connection successful');

      // Create admin user
      const adminUser = {
        id: 'admin',
        email: 'admin@spektif.com',
        name: 'Admin User',
        password: 'admin123',
        role: 'ADMIN',
        organizationId: 'spektif',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      };

      await db.collection('users').doc('admin').set(adminUser);
      console.log('✅ Admin user created');

      // Create organization
      const organization = {
        id: 'spektif',
        name: 'Spektif Agency',
        members: ['admin'],
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      };

      await db.collection('organizations').doc('spektif').set(organization);
      console.log('✅ Organization created');

      // Create sample boards with member and client assignments
      const boards = [
        {
          id: 'sample-board-1',
          title: 'Proje Yonetimi',
          description: 'Ana proje yonetim panosu',
          organizationId: 'spektif',
          members: ['admin', 'emp-1', 'emp-2'], // Admin and both employees
          clientId: 'client-1', // Assigned to Acme Corporation
          color: '#3B82F6',
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        },
        {
          id: 'sample-board-2',
          title: 'Mobil Uygulama',
          description: 'TechStart mobil uygulama projesi',
          organizationId: 'spektif',
          members: ['admin', 'emp-1'], // Admin and John Doe only
          clientId: 'client-2', // Assigned to TechStart
          color: '#10B981',
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        },
        {
          id: 'sample-board-3',
          title: 'Tasarim Projesi',
          description: 'Design Studio logo ve marka tasarimi',
          organizationId: 'spektif',
          members: ['admin', 'emp-2'], // Admin and Jane Smith only
          clientId: 'client-3', // Assigned to Design Studio
          color: '#8B5CF6',
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        }
      ];

      for (const board of boards) {
        await db.collection('boards').doc(board.id).set(board);
      }
      console.log('Sample boards created');

      // Create sample lists for every board (the last one is the "done" list)
      const listTemplates = [
        { key: 'todo', title: 'Yapılacaklar', isDone: false },
        { key: 'doing', title: 'Devam Eden', isDone: false },
        { key: 'done', title: 'Tamamlandı', isDone: true }
      ];
      let listCount = 0;
      for (const board of boards) {
        for (let position = 0; position < listTemplates.length; position++) {
          const template = listTemplates[position];
          await db.collection('boards').doc(board.id).collection('lists').doc(`${board.id}-${template.key}`).set({
            title: template.title,
            position,
            boardId: board.id,
            isDone: template.isDone,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp()
          });
          listCount++;
        }
      }
      console.log('✅ Sample lists created');

      // Create sample cards. memberIds are user document IDs (employees and clients).
      // Due dates are spread over the past and next 3 weeks.
      const daysFromNow = (days: number) => Timestamp.fromMillis(Date.now() + days * DAY_MS);
      const cards = [
        // Board 1 - Proje Yonetimi (employees: emp-1, emp-2; client: client-1)
        { board: 'sample-board-1', list: 'todo', title: 'Web sitesi tasarımı', description: 'Ana sayfa ve iç sayfaların tasarımı', due: 7, memberIds: ['emp-1', 'client-1'] },
        { board: 'sample-board-1', list: 'doing', title: 'Veritabanı kurulumu', description: 'Firebase Firestore veritabanı yapılandırması', due: 3, memberIds: ['emp-1'] },
        { board: 'sample-board-1', list: 'done', title: 'Test ve deploy', description: 'Uygulamanın test edilmesi ve production\'a deploy edilmesi', due: -2, memberIds: ['emp-2'] },
        { board: 'sample-board-1', list: 'todo', title: 'İçerik planı', description: 'Sayfa içeriklerinin hazırlanması', due: -5, memberIds: ['emp-2', 'client-1'] },
        { board: 'sample-board-1', list: 'doing', title: 'Müşteri sunumu', description: 'Tasarım sunumunun hazırlanması', due: 14, memberIds: ['client-1'] },
        // Board 2 - Mobil Uygulama (employees: emp-1; client: client-2)
        { board: 'sample-board-2', list: 'todo', title: 'Uygulama prototipi', description: 'Ana ekranların etkileşimli prototipi', due: 10, memberIds: ['emp-1', 'client-2'] },
        { board: 'sample-board-2', list: 'doing', title: 'API entegrasyonu', description: 'Mobil uygulamanın backend ile bağlanması', due: 1, memberIds: ['emp-1'] },
        { board: 'sample-board-2', list: 'todo', title: 'Mağaza hazırlığı', description: 'App Store ve Play Store kayıtları', due: 20, memberIds: [] },
        { board: 'sample-board-2', list: 'done', title: 'Kullanıcı testleri', description: 'İlk kullanıcı test oturumları', due: -10, memberIds: ['emp-1', 'client-2'] },
        // Board 3 - Tasarim Projesi (employees: emp-2; client: client-3). emp-1 is NOT on this board.
        { board: 'sample-board-3', list: 'todo', title: 'Logo taslakları', description: 'Üç farklı logo yönü', due: 5, memberIds: ['emp-2', 'client-3'] },
        { board: 'sample-board-3', list: 'doing', title: 'Marka rehberi', description: 'Renk, tipografi ve kullanım kuralları', due: -3, memberIds: ['emp-2'] },
        { board: 'sample-board-3', list: 'done', title: 'Renk paleti', description: 'Onaylanan renk paleti', due: -14, memberIds: ['client-3'] },
        { board: 'sample-board-3', list: 'todo', title: 'Kartvizit tasarımı', description: 'Basıma hazır kartvizit dosyaları', due: 18, memberIds: [] }
      ];

      let position = 0;
      for (const card of cards) {
        const board = boards.find(b => b.id === card.board);
        await db.collection('boards').doc(card.board).collection('cards').add({
          title: card.title,
          description: card.description,
          listId: `${card.board}-${card.list}`,
          boardId: card.board,
          organizationId: board?.organizationId,
          position: position++,
          memberIds: card.memberIds,
          dueDate: daysFromNow(card.due),
          labels: [],
          attachments: [],
          comments: [],
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        });
      }
      console.log('✅ Sample cards created');

      // Create sample employees (with passwords for login)
      const employees = [
        {
          id: 'emp-1',
          email: 'john.doe@spektif.com',
          password: 'employee123',
          name: 'John',
          surname: 'Doe',
          position: 'Frontend Developer',
          phone: '+90 555 123 4567',
          role: 'employee',
          organizationId: 'spektif',
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        },
        {
          id: 'emp-2',
          email: 'jane.smith@spektif.com',
          password: 'employee123',
          name: 'Jane',
          surname: 'Smith',
          position: 'Backend Developer',
          phone: '+90 555 987 6543',
          role: 'employee',
          organizationId: 'spektif',
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        }
      ];

      for (const employee of employees) {
        await db.collection('users').doc(employee.id).set(employee);
      }
      console.log('✅ Sample employees created');

      // Create sample clients (with passwords for login)
      const clients = [
        {
          id: 'client-1',
          name: 'Acme Corporation',
          email: 'contact@acme.com',
          password: 'client123',
          phone: '+90 555 111 2233',
          company: 'Acme Corporation',
          address: 'Istanbul, Turkiye',
          notes: 'Ana musteri - web tasarim projeleri',
          status: 'active',
          role: 'client',
          organizationId: 'spektif',
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        },
        {
          id: 'client-2',
          name: 'TechStart Inc',
          email: 'info@techstart.com',
          password: 'client123',
          phone: '+90 555 444 5566',
          company: 'TechStart Inc',
          address: 'Ankara, Turkiye',
          notes: 'Yeni musteri - mobil uygulama gelistirme',
          status: 'active',
          role: 'client',
          organizationId: 'spektif',
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        },
        {
          id: 'client-3',
          name: 'Design Studio',
          email: 'hello@designstudio.com',
          password: 'client123',
          phone: '+90 555 777 8899',
          company: 'Design Studio',
          address: 'Izmir, Turkiye',
          notes: 'Tasarim odakli projeler',
          status: 'inactive',
          role: 'client',
          organizationId: 'spektif',
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        }
      ];

      // Save clients to both collections for different use cases
      for (const client of clients) {
        await db.collection('clients').doc(client.id).set(client);
        // Also add to users collection for login
        await db.collection('users').doc(client.id).set(client);
      }
      console.log('Sample clients created');

      return res.json({
        success: true,
        message: 'Database seeded successfully!',
        data: {
          users: 6, // admin + 2 employees + 3 clients
          organizations: 1,
          boards: boards.length,
          lists: listCount,
          cards: cards.length,
          clients: 3
        }
      });

    } catch (error) {
      logger.error('Seed database error:', error);
      return res.status(500).json({ 
        success: false,
        error: 'Failed to seed database',
        details: error.message 
      });
    }
  });
});

// ============================================================================
// MISSING ENDPOINTS
// ============================================================================

export const deleteList = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
    return cors(req, res, async () => {
      try {
        const { listId } = req.body;

        if (!listId) {
          return res.status(400).json({ error: 'List ID is required' });
        }

        // Delete all cards in the list first
        const cardsSnapshot = await db.collectionGroup('cards')
          .where('listId', '==', listId)
          .get();

        const batch = db.batch();
        cardsSnapshot.docs.forEach(doc => {
          batch.delete(doc.ref);
        });
        await batch.commit();

        // Delete the list
        const listQuery = await db.collectionGroup('lists')
          .where('__name__', '==', listId)
          .get();

        if (listQuery.empty) {
          return res.status(404).json({ error: 'List not found' });
        }

        await listQuery.docs[0].ref.delete();

        return res.json({ success: true });
      } catch (error) {
        console.error('Delete list error:', error);
        return res.status(500).json({ error: 'Internal server error' });
      }
    });
  }
);

export const deleteCard = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
    return cors(req, res, async () => {
      try {
        const { cardId } = req.body;

        if (!cardId) {
          return res.status(400).json({ error: 'Card ID is required' });
        }

        // Find and delete the card
        const cardQuery = await db.collectionGroup('cards')
          .where('__name__', '==', cardId)
          .get();

        if (cardQuery.empty) {
          return res.status(404).json({ error: 'Card not found' });
        }

        await cardQuery.docs[0].ref.delete();

        return res.json({ success: true });
      } catch (error) {
        console.error('Delete card error:', error);
        return res.status(500).json({ error: 'Internal server error' });
      }
    });
  }
);

export const moveCard = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
    return cors(req, res, async () => {
      try {
        const { id: cardId, listId, position, boardId: requestedBoardId } = req.body;

        if (!cardId || !listId || position === undefined) {
          return res.status(400).json({ error: 'Card ID, List ID, and position are required' });
        }

        const located = await locateCard(cardId, requestedBoardId);
        if (!located) {
          return res.status(404).json({ error: 'Card not found' });
        }

        const boardDoc = await db.collection('boards').doc(located.boardId).get();

        await located.ref.update({
          listId,
          position,
          boardId: located.boardId,
          organizationId: boardDoc.data()?.organizationId || '',
          updatedAt: FieldValue.serverTimestamp()
        });

        return res.json({ success: true });
      } catch (error) {
        return respondWithError(res, 'Move card', error);
      }
    });
  }
);

export const reorderLists = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
    return cors(req, res, async () => {
      try {
        const { boardId, listOrders } = req.body;

        if (!boardId || !listOrders || !Array.isArray(listOrders)) {
          return res.status(400).json({ error: 'Board ID and list orders are required' });
        }

        const batch = db.batch();
        
        for (const { id, position } of listOrders) {
          const listRef = db.collection('boards').doc(boardId).collection('lists').doc(id);
          batch.update(listRef, {
            position,
            updatedAt: FieldValue.serverTimestamp()
          });
        }

        await batch.commit();

        return res.json({ success: true });
      } catch (error) {
        console.error('Reorder lists error:', error);
        return res.status(500).json({ error: 'Internal server error' });
      }
    });
  }
);

export const updateBoardBackground = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { boardId, backgroundUrl } = req.body;

      if (!boardId || !backgroundUrl) {
        return res.status(400).json({ error: 'Board ID and background URL are required' });
      }

      await db.collection('boards').doc(boardId).update({
        backgroundUrl,
        updatedAt: FieldValue.serverTimestamp()
      });

      return res.json({ success: true });
    } catch (error) {
      logger.error('Update board background error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

export const getCalendarEvents = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { boardId, startDate, endDate } = req.query;

      if (!boardId) {
        return res.status(400).json({ error: 'Board ID is required' });
      }

      // Get all cards with due dates
      const cardsSnapshot = await db.collection('boards')
        .doc(boardId as string)
        .collection('cards')
        .where('dueDate', '!=', null)
        .get();

      const events = cardsSnapshot.docs.map(doc => {
        const data = doc.data();
        return {
          id: doc.id,
          title: data.title,
          description: data.description,
          dueDate: serializeCard(doc.id, data).dueDate,
          listId: data.listId,
          boardId: boardId,
          memberIds: data.memberIds || [],
          priority: data.priority || 'medium'
        };
      });

      return res.json(events);
    } catch (error) {
      logger.error('Get calendar events error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

// ============================================================================
// CARD MEMBER MANAGEMENT ENDPOINTS
// ============================================================================

/**
 * Shared validation for add/remove member: card is looked up directly under the
 * board, and the user must exist in the same organization as the board.
 */
async function loadCardMembershipContext(boardId: unknown, cardId: unknown, userId: unknown) {
  if (typeof boardId !== 'string' || typeof cardId !== 'string' || typeof userId !== 'string'
      || !boardId || !cardId || !userId) {
    throw new HttpError(400, 'boardId, cardId and userId are required');
  }

  const boardRef = db.collection('boards').doc(boardId);
  const cardRef = boardRef.collection('cards').doc(cardId);
  const [boardDoc, cardDoc] = await Promise.all([boardRef.get(), cardRef.get()]);

  if (!boardDoc.exists) {
    throw new HttpError(404, 'Board not found');
  }
  if (!cardDoc.exists) {
    throw new HttpError(404, 'Card not found');
  }

  const user = await requireOrgUser(userId, boardDoc.data()?.organizationId);
  return { boardRef, cardRef, user };
}

export const addCardMember = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { boardId, cardId, userId } = req.body;
      const { boardRef, cardRef, user } = await loadCardMembershipContext(boardId, cardId, userId);

      await cardRef.update({
        memberIds: FieldValue.arrayUnion(userId),
        updatedAt: FieldValue.serverTimestamp()
      });

      // Employees get access to the board; clients only see the cards they are on.
      if (NON_CLIENT_ROLES.includes(normalizeRole(user.role))) {
        await boardRef.update({
          members: FieldValue.arrayUnion(userId),
          updatedAt: FieldValue.serverTimestamp()
        });
      }

      const updated = await cardRef.get();
      return res.json({ success: true, memberIds: updated.data()?.memberIds || [] });
    } catch (error) {
      return respondWithError(res, 'Add card member', error);
    }
  });
});

export const removeCardMember = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { boardId, cardId, userId } = req.body;
      const { cardRef } = await loadCardMembershipContext(boardId, cardId, userId);

      // Board access is intentionally kept when someone is removed from a card.
      await cardRef.update({
        memberIds: FieldValue.arrayRemove(userId),
        updatedAt: FieldValue.serverTimestamp()
      });

      const updated = await cardRef.get();
      return res.json({ success: true, memberIds: updated.data()?.memberIds || [] });
    } catch (error) {
      return respondWithError(res, 'Remove card member', error);
    }
  });
});

// ============================================================================
// DEADLINES AND CLIENT CARDS
// ============================================================================

const DEFAULT_DEADLINE_DAYS = 14;
const MAX_DEADLINE_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export const getUpcomingDeadlines = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { organizationId, userId } = req.query;
      if (typeof organizationId !== 'string' || typeof userId !== 'string' || !organizationId || !userId) {
        throw new HttpError(400, 'organizationId and userId are required');
      }

      let days = DEFAULT_DEADLINE_DAYS;
      if (req.query.days !== undefined) {
        days = Number(req.query.days);
        if (!Number.isInteger(days) || days < 1 || days > MAX_DEADLINE_DAYS) {
          throw new HttpError(400, `days must be an integer between 1 and ${MAX_DEADLINE_DAYS}`);
        }
      }

      const user = await requireOrgUser(userId, organizationId);
      const role = normalizeRole(user.role);
      if (!NON_CLIENT_ROLES.includes(role)) {
        throw new HttpError(403, 'Deadlines are only available to staff users');
      }

      const now = Date.now();
      const windowEnd = Timestamp.fromMillis(now + days * DAY_MS);

      // Everything due up to the end of the window (this includes overdue cards).
      const cardsSnapshot = await db.collectionGroup('cards')
        .where('organizationId', '==', organizationId)
        .where('dueDate', '<=', windowEnd)
        .get();

      const { boards, lists } = await loadBoardAndListContext(cardsSnapshot.docs);

      const deadlines = cardsSnapshot.docs.flatMap(doc => {
        const data = doc.data();
        const boardId = doc.ref.parent.parent?.id as string;
        const list = lists.get(`${boardId}/${data.listId}`);
        const dueDate = (data.dueDate as Timestamp).toDate();
        const overdue = dueDate.getTime() < now;

        if (overdue && isDoneList(list)) return [];
        if (role !== 'admin' && !(data.memberIds || []).includes(userId)) return [];

        return [{
          cardId: doc.id,
          title: data.title,
          boardId,
          boardTitle: boards.get(boardId)?.title || '',
          listTitle: list?.title || '',
          dueDate: dueDate.toISOString(),
          memberIds: data.memberIds || [],
          overdue
        }];
      });

      deadlines.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      return res.json(deadlines);
    } catch (error) {
      return respondWithError(res, 'Get upcoming deadlines', error);
    }
  });
});

export const getClientCards = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { organizationId, clientId } = req.query;
      if (typeof organizationId !== 'string' || typeof clientId !== 'string' || !organizationId || !clientId) {
        throw new HttpError(400, 'organizationId and clientId are required');
      }

      const client = await requireOrgUser(clientId, organizationId);
      if (normalizeRole(client.role) !== 'client') {
        throw new HttpError(403, 'Only clients can use this endpoint');
      }

      const cardsSnapshot = await db.collectionGroup('cards')
        .where('organizationId', '==', organizationId)
        .where('memberIds', 'array-contains', clientId)
        .get();

      const { boards, lists } = await loadBoardAndListContext(cardsSnapshot.docs);

      // Internal data (comments, member list, labels) is deliberately not returned.
      const cards = cardsSnapshot.docs.map(doc => {
        const data = doc.data();
        const boardId = doc.ref.parent.parent?.id as string;
        return {
          cardId: doc.id,
          title: data.title,
          description: data.description || '',
          boardTitle: boards.get(boardId)?.title || '',
          listTitle: lists.get(`${boardId}/${data.listId}`)?.title || '',
          dueDate: serializeCard(doc.id, data).dueDate,
          attachmentCount: Array.isArray(data.attachments) ? data.attachments.length : 0
        };
      });

      return res.json(cards);
    } catch (error) {
      return respondWithError(res, 'Get client cards', error);
    }
  });
});

// ============================================================================
// CARD ATTACHMENT MANAGEMENT ENDPOINTS
// ============================================================================

export const getCardAttachments = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { cardId, boardId } = req.query;

      if (!cardId || !boardId) {
        return res.status(400).json({ error: 'Card ID and Board ID are required' });
      }

      // Get attachments for the specific card
      const attachmentsSnapshot = await db.collection('files')
        .where('cardId', '==', cardId)
        .where('boardId', '==', boardId)
        .orderBy('uploadedAt', 'desc')
        .get();

      const attachments = attachmentsSnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));

      return res.json(attachments);
    } catch (error) {
      logger.error('Get card attachments error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

export const updateCardAttachments = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { cardId, boardId, attachmentId } = req.body;

      if (!cardId || !boardId || !attachmentId) {
        return res.status(400).json({ error: 'Card ID, Board ID, and attachment ID are required' });
      }

      // Find the card
      const boardsSnapshot = await db.collection('boards').get();
      let cardRef = null;
      
      for (const boardDoc of boardsSnapshot.docs) {
        const cardDoc = await boardDoc.ref.collection('cards').doc(cardId).get();
        if (cardDoc.exists) {
          cardRef = cardDoc.ref;
          break;
        }
      }

      if (!cardRef) {
        return res.status(404).json({ error: 'Card not found' });
      }

      // Get attachment info
      const attachmentDoc = await db.collection('files').doc(attachmentId).get();
      if (!attachmentDoc.exists) {
        return res.status(404).json({ error: 'Attachment not found' });
      }

      const attachmentData = attachmentDoc.data();
      const cardData = (await cardRef.get()).data();
      const currentAttachments = cardData?.attachments || [];

      // Add attachment to card if not already present
      const attachmentExists = currentAttachments.some((att: any) => att.id === attachmentId);
      
      if (!attachmentExists) {
        const newAttachment = {
          id: attachmentId,
          name: attachmentData?.fileName,
          url: attachmentData?.url,
          size: attachmentData?.size,
          mimeType: attachmentData?.mimeType,
          uploadedAt: attachmentData?.uploadedAt
        };

        const updatedAttachments = [...currentAttachments, newAttachment];

        await cardRef.update({
          attachments: updatedAttachments,
          updatedAt: FieldValue.serverTimestamp()
        });

        return res.json({ 
          success: true, 
          attachment: newAttachment,
          totalAttachments: updatedAttachments.length
        });
      } else {
        return res.json({ 
          success: true, 
          message: 'Attachment already exists on card',
          totalAttachments: currentAttachments.length
        });
      }
    } catch (error) {
      logger.error('Update card attachments error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});

export const removeCardAttachment = onRequest(
  { 
    cors: true,
    invoker: "public"
  },
  async (req: Request, res: Response) => {
  return cors(req, res, async () => {
    try {
      const { cardId, boardId, attachmentId } = req.body;

      if (!cardId || !boardId || !attachmentId) {
        return res.status(400).json({ error: 'Card ID, Board ID, and attachment ID are required' });
      }

      // Find the card
      const boardsSnapshot = await db.collection('boards').get();
      let cardRef = null;
      
      for (const boardDoc of boardsSnapshot.docs) {
        const cardDoc = await boardDoc.ref.collection('cards').doc(cardId).get();
        if (cardDoc.exists) {
          cardRef = cardDoc.ref;
          break;
        }
      }

      if (!cardRef) {
        return res.status(404).json({ error: 'Card not found' });
      }

      const cardData = (await cardRef.get()).data();
      const currentAttachments = cardData?.attachments || [];
      
      // Remove attachment
      const updatedAttachments = currentAttachments.filter((att: any) => att.id !== attachmentId);

      await cardRef.update({
        attachments: updatedAttachments,
        updatedAt: FieldValue.serverTimestamp()
      });

      return res.json({ 
        success: true, 
        totalAttachments: updatedAttachments.length
      });
    } catch (error) {
      logger.error('Remove card attachment error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
});
