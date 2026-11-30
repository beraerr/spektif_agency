/**
 * Demo conversations for the chat. Like demo-data.ts this is seed content: the
 * only place where fixed ids are allowed. Messages are grouped in "bursts"; a
 * burst starts `hoursAgo` hours before the seed runs and its lines follow a
 * few minutes apart, so the history always looks recent.
 */
import { ClientId, CLIENT_IDS, StaffId, STAFF_IDS } from './demo-data';

const S = STAFF_IDS;
const C = CLIENT_IDS;

export type ChatSender = StaffId | ClientId;

export interface DemoChatBurst {
  hoursAgo: number;
  /** `edited` / `deleted` seed the message in that state so the demo shows both. */
  lines: [sender: ChatSender, text: string, state?: 'edited' | 'deleted'][];
}

export interface DemoChatConversation {
  bursts: DemoChatBurst[];
  /** Hours ago a member last read the channel; members not listed have read everything. */
  unreadSince?: Partial<Record<ChatSender, number>>;
}

export const DEMO_GENERAL_CHAT: DemoChatConversation = {
  unreadSince: { [S.admin]: 20, [S.lena]: 9 },
  bursts: [
    {
      hoursAgo: 162,
      lines: [
        [S.elena, 'Good morning everyone. Quick reminder: the office is closed on Friday afternoon for the building fire drill.'],
        [S.admin, 'Thanks Elena. Please take your laptops with you, the drill starts at 14:00.'],
        [S.tom, 'Will the drill take long? I have a retouching export running.'],
        [S.elena, 'About 30 minutes. Exports keep running, just lock your screen.']
      ]
    },
    {
      hoursAgo: 140,
      lines: [
        [S.marcus, 'Finance reminder: please send your expense receipts for last month by Wednesday.'],
        [S.jonas, 'Sent mine this morning, including the taxi to the Harbor Hotel shoot.'],
        [S.marcus, 'Got it, thank you Jonas.'],
        [S.jonas, 'Sorry, wrong channel, please ignore my previous message.', 'deleted']
      ]
    },
    {
      hoursAgo: 96,
      lines: [
        [S.daniel, 'Production team: the gimbal and the new lenses arrived. They are in the equipment cabinet, please sign them out in the sheet.'],
        [S.leo, 'Nice, I will take the 35 mm for the Bella Vista menu shoot.'],
        [S.sofia, 'Creative team sync moves to 10:30 tomorrow, the meeting room is taken at 10:00.']
      ]
    },
    {
      hoursAgo: 46,
      lines: [
        [S.admin, 'Reminder: Velora Motors launch is next Wednesday. Production team, please check the call sheet.'],
        [S.jonas, 'Call sheet is pinned in the Creative Studio channel.'],
        [S.admin, 'Perfect.']
      ]
    },
    {
      hoursAgo: 27,
      lines: [
        [S.elena, 'Team lunch on Thursday at 13:00, the Italian place around the corner. Please reply with your dietary needs.'],
        [S.mila, 'Vegetarian for me, please.'],
        [S.tom, 'Same here, vegetarian.'],
        [S.leo, 'Anything with truffle. I mean it.']
      ]
    },
    {
      hoursAgo: 8,
      lines: [
        [S.admin, 'Heads up: the Wi-Fi password changes on Monday. IT will send the new one to everyone by email.'],
        [S.sofia, 'Thanks. Also a reminder to update your out-of-office status before you leave for the shoot trips.'],
        [S.elena, 'Good point, thank you Sofia.']
      ]
    },
    {
      hoursAgo: 2,
      lines: [
        [S.elena, 'Quarterly planning workshop is on the calendar for the 12th. Please bring one idea for improving our workflow.'],
        [S.nina, 'I have mine ready already: a shared folder structure for raw footage.'],
        [S.daniel, 'Seconding that one.']
      ]
    }
  ]
};

export const DEMO_BOARD_CHATS: Record<string, DemoChatConversation> = {
  'creative-studio': {
    unreadSince: { [S.admin]: 30, [S.lena]: 12 },
    bursts: [
      {
        hoursAgo: 160,
        lines: [
          [S.sofia, 'New week, new board. Priorities: the Glow Beauty logo concepts and the Velora launch coverage.'],
          [S.lena, 'I am on the logo. Two sketches are done, the third one is coming tomorrow.'],
          [S.sofia, 'Good. Keep the rose-pink brand colour, but softer.', 'edited']
        ]
      },
      {
        hoursAgo: 120,
        lines: [
          [S.leo, 'Bella Vista menu shoot is booked for Monday 11:00. I need Tom for the retouching afterwards.'],
          [S.tom, 'Fine with me, I will keep the afternoon free.'],
          [S.daniel, 'Leo, take the 35 mm and the reflector. The restaurant has big windows, so natural light only.']
        ]
      },
      {
        hoursAgo: 100,
        lines: [
          [S.jonas, 'Velora launch: call time is 08:30 in the showroom main hall. Chris takes the stage camera, Leo does detail shots, I cover the reveal.'],
          [S.chris, 'Batteries and cards are checked for all cameras.'],
          [S.leo, 'I will upload the first selects the same evening.']
        ]
      },
      {
        hoursAgo: 74,
        lines: [
          [S.jonas, 'Mira Lane concert on Thursday: soundcheck is at 17:00, the show starts at 19:00. Crew call time is 14:30 at the arena loading dock.'],
          [S.chris, 'Three cameras: front of house, stage left and a handheld. I take the handheld.'],
          [S.jonas, 'Correct. Leo, you shoot stills from the pit during the first three songs only.'],
          [S.leo, 'Understood. I will ask the stage manager about the pit rules at soundcheck.'],
          [S.nina, 'Please give me a rough shot list so I can plan the multicam sync for the aftermovie.']
        ]
      },
      {
        hoursAgo: 52,
        lines: [
          [S.jonas, 'Backstage interviews with Mira are at 15:30, before soundcheck. Ten minutes each, three questions.'],
          [S.sofia, 'Please keep the questions on the tour and the new album. Nothing about the label.'],
          [S.jonas, 'Noted.']
        ]
      },
      {
        hoursAgo: 31,
        lines: [
          [S.tom, 'Retouching of the Bella Vista menu photos is finished. Final files are on the card.'],
          [S.sofia, 'Thanks Tom. The client asked for a warmer tone on the tiramisu shot, can you check that one again?'],
          [S.tom, 'On it.']
        ]
      },
      {
        hoursAgo: 14,
        lines: [
          [S.ayla, 'The Harbor Hotel DJ night post is live. The Friday night shoot footage will drive the weekend reel.'],
          [S.jonas, 'Night shoot call time is 22:00 at the Skyline Lounge. Bring fast lenses.'],
          [S.chris, 'Bringing the 50 mm f/1.4 and the tripod.']
        ]
      },
      {
        hoursAgo: 3,
        lines: [
          [S.nina, 'Aftermovie: I will start the multicam sync as soon as the concert footage is ingested. Please name the card folders by camera position.'],
          [S.daniel, 'Will do. Front of house, stage left, handheld.']
        ]
      }
    ]
  },
  'software-development': {
    unreadSince: { [S.admin]: 26 },
    bursts: [
      {
        hoursAgo: 150,
        lines: [
          [S.arjun, 'Sprint planning: Harbor Hotel website is the main item this week, then the Bella Vista app prototype.'],
          [S.emma, 'I can take the frontend of the Harbor site, the design is final.'],
          [S.ryan, 'I will do the booking API integration.']
        ]
      },
      {
        hoursAgo: 110,
        lines: [
          [S.mila, 'Bella Vista app: the menu screen and the reservation flow run on both iOS and Android now.'],
          [S.arjun, 'Nice. Please record a short screen capture for the client update.'],
          [S.mila, 'Will do tomorrow after the push notification test.']
        ]
      },
      {
        hoursAgo: 80,
        lines: [
          [S.ryan, 'Velora client portal: the document upload endpoint is done. Files up to 25 MB for now.'],
          [S.emma, 'I will connect it to the upload component this afternoon.'],
          [S.arjun, 'Remember the file type validation on both sides.']
        ]
      },
      {
        hoursAgo: 50,
        lines: [
          [S.emma, 'Harbor site is on the staging server: https://staging.harborhotel.example. Please click through the booking form.'],
          [S.ryan, 'Found one thing: the date picker shows the wrong first day of the week in Polish.'],
          [S.emma, 'Good catch, fixing it now.']
        ]
      },
      {
        hoursAgo: 22,
        lines: [
          [S.arjun, 'Maintenance retainers: Glow Beauty and Velora updates are scheduled for Friday. Please finish open tickets before that.'],
          [S.mila, 'Nothing open on my side.'],
          [S.ryan, 'One dependency update left for Velora, I will do it tomorrow morning.']
        ]
      },
      {
        hoursAgo: 4,
        lines: [
          [S.emma, 'Date picker fix is merged and deployed to staging.'],
          [S.arjun, 'Great, I will schedule the production release for Thursday morning.']
        ]
      }
    ]
  },
  management: {
    unreadSince: { [S.admin]: 40 },
    bursts: [
      {
        hoursAgo: 156,
        lines: [
          [S.elena, 'Agenda for Monday leadership sync: capacity next week, the Velora launch, and the Q1 budget.'],
          [S.daniel, 'Production is fully booked Wednesday to Friday, so no new shoots before next Monday.'],
          [S.sofia, 'Creative has room for one more small project.']
        ]
      },
      {
        hoursAgo: 120,
        lines: [
          [S.marcus, 'Invoicing review: two invoices are overdue by more than 14 days. I will send reminders today.'],
          [S.admin, 'Please keep the tone friendly, both are long-term clients.'],
          [S.marcus, 'Of course.']
        ]
      },
      {
        hoursAgo: 90,
        lines: [
          [S.arjun, 'Q1 budget: I would like to add one more device for mobile testing.'],
          [S.marcus, 'Send me the price and I will add it to the draft.'],
          [S.arjun, 'Will do, it is a mid-range Android phone.']
        ]
      },
      {
        hoursAgo: 60,
        lines: [
          [S.elena, 'Client review with Velora Motors is on Friday at 11:00. Sofia and Daniel, please prepare two slides each.'],
          [S.sofia, 'Creative recap is ready, I only need the final numbers from the launch.'],
          [S.daniel, 'Production recap will be done after Wednesday.']
        ]
      },
      {
        hoursAgo: 34,
        lines: [
          [S.admin, 'Thanks all. One more point for the sync: we should decide on hiring a second video editor before Q1.'],
          [S.elena, 'Agreed, let us put it on the agenda for next Monday.']
        ]
      },
      {
        hoursAgo: 9,
        lines: [
          [S.marcus, 'Budget draft v2 is in the shared folder. Please comment by Thursday.'],
          [S.elena, 'Will do. Thanks Marcus.']
        ]
      }
    ]
  }
};

export const DEMO_CLIENT_CHATS: Record<ClientId, DemoChatConversation> = {
  [C.bella]: {
    unreadSince: { [S.admin]: 15 },
    bursts: [
      {
        hoursAgo: 158,
        lines: [
          [S.ayla, 'Hello Bella Vista team! This is our shared channel for questions and feedback on your content.'],
          [C.bella, 'Hi Ayla, great to have it. We love the pasta night post from last week.'],
          [S.ayla, 'Thank you! Leo will photograph the new seasonal menu on Monday at 11:00.']
        ]
      },
      {
        hoursAgo: 130,
        lines: [
          [C.bella, 'Monday works. The kitchen will have the new dishes ready from 10:30.'],
          [S.leo, 'Perfect, I will arrive at 10:15 to set up. Natural light only, so please keep the blinds open.'],
          [C.bella, 'Of course.']
        ]
      },
      {
        hoursAgo: 100,
        lines: [
          [S.tom, 'The menu photos are retouched and uploaded to the card. Two sets: pasta and desserts.'],
          [C.bella, 'They look wonderful! The pasta shots are exactly the style we wanted.'],
          [C.bella, 'One small thing: the tiramisu looks a bit cold, could it be warmer?'],
          [S.tom, 'Sure, I will warm up the tones on the tiramisu and the other desserts.']
        ]
      },
      {
        hoursAgo: 72,
        lines: [
          [S.tom, 'Updated dessert photos are on the card. Warmer tone, same crop.'],
          [C.bella, 'Much better, thank you. Please use the tiramisu one for Friday.'],
          [S.ayla, 'Scheduled for Friday at 12:00.']
        ]
      },
      {
        hoursAgo: 40,
        lines: [
          [C.bella, 'Quick question: can we also have a reel of the chef plating the signature pasta?'],
          [S.nina, 'Yes, I already started a rough cut. I am waiting for a few close-up clips from Leo.'],
          [S.leo, 'Clips are coming tonight.']
        ]
      },
      {
        hoursAgo: 18,
        lines: [
          [S.nina, 'Plating reel rough cut is on the card. Around 25 seconds.'],
          [C.bella, 'Love the pace. Could the last shot be the finished plate with the steam?'],
          [S.nina, 'Good idea, I will re-order the ending.']
        ]
      },
      {
        hoursAgo: 5,
        lines: [
          [S.ayla, 'We will also prepare the story set for your Thursday wine night.'],
          [C.bella, 'Thanks, please mention the live music at 20:00.']
        ]
      }
    ]
  },
  [C.glow]: {
    bursts: [
      {
        hoursAgo: 150,
        lines: [
          [S.sofia, 'Hello Glow Beauty team, this is our shared channel. Lena and Tom are working on your new logo.'],
          [C.glow, 'Hi! We are really excited about the new look. Softer, but still recognisable.'],
          [S.lena, 'That is exactly the brief. The first two concepts are sketched.']
        ]
      },
      {
        hoursAgo: 110,
        lines: [
          [S.lena, 'First concept uses a rounded wordmark with a small petal icon. The second one is a monogram.'],
          [C.glow, 'The petal icon is lovely. The monogram feels a bit too formal for us.'],
          [S.lena, 'Understood, I will drop the monogram and refine the petal version.']
        ]
      },
      {
        hoursAgo: 70,
        lines: [
          [S.ayla, 'The gel manicure before/after post is live.'],
          [C.glow, 'Saw it, it is getting lots of likes. Thank you!'],
          [S.ayla, 'We are also working on the gift card campaign visuals, two colour directions for your review.']
        ]
      },
      {
        hoursAgo: 30,
        lines: [
          [S.tom, 'Gift card visuals: option A is rose pink with gold lines, option B is a soft cream with a pink petal.'],
          [C.glow, 'We prefer option B. Can the price tiers be larger?'],
          [S.tom, 'Yes, I will update that.']
        ]
      },
      {
        hoursAgo: 6,
        lines: [
          [S.sofia, 'Reminder: please send us the opening hours for the holiday weeks and we will add them to the posts.'],
          [C.glow, 'Will send them tomorrow morning.']
        ]
      }
    ]
  },
  [C.mira]: {
    bursts: [
      {
        hoursAgo: 165,
        lines: [
          [S.ayla, 'Hi Mira, welcome to the shared channel. Here we will coordinate content around the tour.'],
          [C.mira, 'Hi everyone! The tour announcement went great, thank you.'],
          [S.lena, 'Glad you like it. The Riverside Arena poster is the next big piece.']
        ]
      },
      {
        hoursAgo: 120,
        lines: [
          [S.lena, 'Riverside Arena poster draft is on the card. Purple gradient, your portrait in the centre.'],
          [C.mira, 'I like the colours. Could the date be bigger?'],
          [S.lena, 'Sure, updated version coming in an hour.']
        ]
      },
      {
        hoursAgo: 80,
        lines: [
          [S.jonas, 'About Thursday: crew call time is 14:30 at the loading dock, soundcheck at 17:00, show at 19:00.'],
          [C.mira, 'Perfect. I can give three short backstage interviews at 15:30.'],
          [S.jonas, 'That works for us, ten minutes each.']
        ]
      },
      {
        hoursAgo: 48,
        lines: [
          [C.mira, 'Is it okay if my guitarist joins the first interview?'],
          [S.jonas, 'Absolutely, we will set up two chairs.'],
          [S.leo, 'I will take a few portraits of both of you before soundcheck.']
        ]
      },
      {
        hoursAgo: 20,
        lines: [
          [S.chris, 'Camera check done for Thursday: three cameras, backup batteries, and a spare card for each.'],
          [C.mira, 'Thanks Chris! See you all at the arena.']
        ]
      },
      {
        hoursAgo: 3,
        lines: [
          [S.nina, 'After the show we will start the aftermovie right away. A first rough cut should be ready early next week.'],
          [C.mira, 'Can not wait!']
        ]
      }
    ]
  },
  [C.velora]: {
    unreadSince: { [S.admin]: 10 },
    bursts: [
      {
        hoursAgo: 160,
        lines: [
          [S.sofia, 'Hello Velora team, this is our shared channel for the EV launch.'],
          [C.velora, 'Hi Sofia, thank you. The teaser posts performed above our expectations.'],
          [S.lena, 'Great to hear. The countdown graphics are scheduled for the last five days.']
        ]
      },
      {
        hoursAgo: 118,
        lines: [
          [C.velora, 'Launch day schedule: doors at 10:00, reveal at 10:30, stage presentation until 11:15.'],
          [S.jonas, 'Thanks. Our crew call time is 08:30 in the main hall.'],
          [C.velora, 'We will have the hall open from 08:00.']
        ]
      },
      {
        hoursAgo: 88,
        lines: [
          [S.ayla, 'Launch day announcement post is ready for review.'],
          [C.velora, 'Approved. Please post it at 10:30 sharp, together with the reveal.'],
          [S.ayla, 'Will do.']
        ]
      },
      {
        hoursAgo: 60,
        lines: [
          [S.leo, 'For the detail shots we need the cars in the hall by Tuesday evening if possible.'],
          [C.velora, 'They will arrive Tuesday at 18:00 and be uncovered Wednesday morning.']
        ]
      },
      {
        hoursAgo: 24,
        lines: [
          [S.nina, 'Aftermovie plan: 90 seconds, with the reveal, the guests arriving and two interviews with the product team.'],
          [C.velora, 'Sounds right. Our product lead is available for an interview at 11:30.'],
          [S.jonas, 'Booked.']
        ]
      },
      {
        hoursAgo: 7,
        lines: [
          [C.velora, 'We would also like a short press kit with five hero images after the event.'],
          [S.sofia, 'Of course, we will add it to next week plan.']
        ]
      }
    ]
  },
  [C.harbor]: {
    bursts: [
      {
        hoursAgo: 155,
        lines: [
          [S.ayla, 'Hello Harbor Hotel team, welcome to the shared channel.'],
          [C.harbor, 'Thank you Ayla. The deluxe suite reel got a lot of attention.'],
          [S.jonas, 'Great. Next we are planning night content at the Skyline Lounge.']
        ]
      },
      {
        hoursAgo: 100,
        lines: [
          [S.jonas, 'Night shoot is planned for Friday at 22:00. We need access to the rooftop from 21:30.'],
          [C.harbor, 'No problem, the lounge manager will meet you at the lift.'],
          [S.chris, 'Please keep the lights at the bar dimmed, we shoot with available light.']
        ]
      },
      {
        hoursAgo: 62,
        lines: [
          [C.harbor, 'The DJ for Friday is confirmed. He starts at 22:00.'],
          [S.ayla, 'Thanks, I will announce the DJ night on the lounge account tomorrow.']
        ]
      },
      {
        hoursAgo: 36,
        lines: [
          [S.emma, 'The new website is on staging, please check the room pages and the booking form.'],
          [C.harbor, 'Looks great. The family room photos should be updated, we have new ones.'],
          [S.leo, 'Send them over, I will retouch them the same day.']
        ]
      },
      {
        hoursAgo: 11,
        lines: [
          [S.ryan, 'Booking form is connected to your reservation system in the test environment.'],
          [C.harbor, 'We will test it tomorrow morning and report back.']
        ]
      }
    ]
  }
};

export interface DemoDirectChat extends DemoChatConversation {
  between: [StaffId, StaffId];
}

export const DEMO_DIRECT_CHATS: DemoDirectChat[] = [
  {
    between: [S.sofia, S.lena],
    unreadSince: { [S.lena]: 6 },
    bursts: [
      {
        hoursAgo: 90,
        lines: [
          [S.sofia, 'Lena, how far are you with the Glow logo?'],
          [S.lena, 'Two concepts are done, the third one needs another hour tomorrow.'],
          [S.sofia, 'Good. Please send me a PDF of the two concepts before the client call.']
        ]
      },
      {
        hoursAgo: 40,
        lines: [
          [S.lena, 'PDF is in the shared folder. The client leans towards the petal icon.'],
          [S.sofia, 'Great, let us refine that one.'],
          [S.lena, 'On it.']
        ]
      },
      {
        hoursAgo: 6,
        lines: [
          [S.sofia, 'Can you also prepare a one-colour version of the petal logo for the stamp?'],
          [S.sofia, 'No rush, by Friday is fine.']
        ]
      }
    ]
  },
  {
    between: [S.jonas, S.chris],
    bursts: [
      {
        hoursAgo: 120,
        lines: [
          [S.jonas, 'Chris, did you test the stage camera on the new tripod head?'],
          [S.chris, 'Yes, it is smooth. I would still bring the old one as backup.'],
          [S.jonas, 'Agreed.']
        ]
      },
      {
        hoursAgo: 52,
        lines: [
          [S.chris, 'For the concert I would like to use the 24 to 70 on the handheld. Is the 70 to 200 reserved?'],
          [S.jonas, 'It is with Leo for the pit. Take the 24 to 70.']
        ]
      },
      {
        hoursAgo: 30,
        lines: [
          [S.chris, 'Do we need the ND filters for the night shoot at the Skyline Lounge?'],
          [S.jonas, 'No, it will be dark. Bring the fast lenses instead.']
        ]
      },
      {
        hoursAgo: 12,
        lines: [
          [S.jonas, 'Let us meet at 14:00 at the office to load the car on Thursday.'],
          [S.chris, 'Sounds good, I will bring the spare batteries.']
        ]
      }
    ]
  },
  {
    between: [S.admin, S.elena],
    unreadSince: { [S.admin]: 5 },
    bursts: [
      {
        hoursAgo: 130,
        lines: [
          [S.admin, 'Elena, can you take a look at the capacity plan for the launch week?'],
          [S.elena, 'Sure. Production is full, creative has a little room. I will send a summary.'],
          [S.admin, 'Thanks.']
        ]
      },
      {
        hoursAgo: 70,
        lines: [
          [S.elena, 'Summary is in the management channel. I suggest we move the Northwind pitch to next week.'],
          [S.admin, 'Agreed, let me tell them.']
        ]
      },
      {
        hoursAgo: 24,
        lines: [
          [S.admin, 'Northwind is fine with next Thursday.'],
          [S.elena, 'Great, I will block the meeting room.']
        ]
      },
      {
        hoursAgo: 5,
        lines: [
          [S.elena, 'One more thing: should we add Marcus to the client review with Velora?'],
          [S.elena, 'He could answer questions on the invoicing.']
        ]
      }
    ]
  }
];
