"use client";

import React, { Suspense } from "react";
import AnimatedAuthCard from "@/components/AnimatedAuthCard";

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center p-8 text-sm font-bold text-slate-500">
          Loading sign-in...
        </div>
      }
    >
      <AnimatedAuthCard mode="login" />
    </Suspense>
  );
}
