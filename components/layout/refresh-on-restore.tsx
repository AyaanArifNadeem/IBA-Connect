"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** Refresh server-rendered counts when Next restores a previously hidden page. */
export function RefreshOnRestore() {
  const router = useRouter();
  const hasBeenVisible = useRef(false);

  useEffect(() => {
    if (hasBeenVisible.current) router.refresh();
    hasBeenVisible.current = true;
  }, [router]);

  return null;
}
