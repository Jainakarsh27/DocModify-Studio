"use client";

import React, { Suspense } from "react";
import AnimatedAuthCard from "@/components/AnimatedAuthCard";

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center p-8 text-sm font-bold text-slate-500">
          Loading registration...
        </div>
      }
    >
      <AnimatedAuthCard mode="register" />
    </Suspense>
  );
}
