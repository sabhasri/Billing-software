"use client";

// Customer Groups has been removed from the UI (kept as a harmless redirect
// since this session has no permission to delete files on disk).
// The underlying database table/API are untouched.

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function CustomerGroupsRemovedPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/customers");
  }, [router]);

  return null;
}
