"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** Refresh server-rendered counts when Next shows a page with potentially stale data. */
export function RefreshOnRestore({ refreshOnMount = false }: { refreshOnMount?: boolean }) {
  const router = useRouter();
  const hasBeenVisible = useRef(false);

  useEffect(() => {
    if (hasBeenVisible.current || refreshOnMount) router.refresh();
    hasBeenVisible.current = true;
  }, [router, refreshOnMount]);

  return null;
}
