"use client";

import { useEffect } from "react";
import { sendDailyVisit } from "@/lib/app-stats";

/** Sends one anonymous visit a day to the owner's private stats. Renders nothing. */
export function AppStats() {
  useEffect(() => {
    sendDailyVisit("stocks-rebalancer");
  }, []);
  return null;
}
