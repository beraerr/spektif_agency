import { DefaultSession } from "next-auth"
import type { EmployeeLevel } from "@/types/user"

declare module "next-auth" {
  interface Session {
    user: {
      id: string
      role: string
      level?: EmployeeLevel
      organizationId: string
    } & DefaultSession["user"]
  }

  interface User {
    role: string
    level?: EmployeeLevel
    organizationId: string
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string
    role: string
    organizationId: string
    level?: EmployeeLevel
  }
}
