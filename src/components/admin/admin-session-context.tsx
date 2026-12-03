"use client";

import React, { createContext, useContext } from "react";
import type { StaffRole } from "@/db/schema/common";

export interface AdminSessionInfo {
  id: string;
  email: string;
  fullName: string;
  honorific: string | null;
  titleLabel: string | null;
  role: StaffRole;
  ministryId: string | null;
  ministryName: string | null;
}

const AdminSessionContext = createContext<AdminSessionInfo | null>(null);

export function AdminSessionProvider({
  user,
  children,
}: {
  user: AdminSessionInfo;
  children: React.ReactNode;
}) {
  return (
    <AdminSessionContext.Provider value={user}>
      {children}
    </AdminSessionContext.Provider>
  );
}

export function useAdminSession(): AdminSessionInfo | null {
  return useContext(AdminSessionContext);
}
