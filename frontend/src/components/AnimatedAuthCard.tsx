"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { authGoogle, authLogin, authRegister } from "@/lib/api";

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            callback: (resp: { credential?: string }) => void;
          }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

type FocusField = "idle" | "name" | "email" | "password";
type IntroPhase = "crouch" | "leap" | "land" | "lean" | "walkoff";

function AnimatedVismeCharacter({
  phase,
  focusField,
  showPassword,
  lookProgress,
  mouseOffset,
  hasError,
}: {
  phase: IntroPhase;
  focusField: FocusField;
  showPassword: boolean;
  lookProgress: number;
  mouseOffset: { x: number; y: number };
  hasError: boolean;
}) {
  const [blink, setBlink] = useState(false);

  useEffect(() => {
    const id = setInterval(() => {
      setBlink(true);
      setTimeout(() => setBlink(false), 130);
    }, 3400);
    return () => clearInterval(id);
  }, []);

  const isCoveringEyes =
    phase === "lean" && focusField === "password" && !showPassword;
  const isPeeking =
    phase === "lean" && focusField === "password" && showPassword;

  // Pupil tracking inside eyes
  let pupilX = mouseOffset.x * 2.4;
  let pupilY = mouseOffset.y * 1.6;
  if (focusField === "email" || focusField === "name") {
    pupilX = 1.5 + lookProgress * 2.5;
    pupilY = 0.8;
  } else if (isPeeking) {
    pupilX = 2.6;
    pupilY = 1.2;
  }

  const headRotate =
    phase === "crouch"
      ? 8
      : phase === "leap"
      ? -6
      : phase === "walkoff"
      ? 4
      : focusField === "email" || focusField === "name"
      ? -4 + lookProgress * 8
      : isCoveringEyes
      ? -8
      : mouseOffset.x * 3;

  // Overall character horizontal/vertical stage motion matching video frames 0..5
  const stageTransform =
    phase === "crouch"
      ? { x: -16, y: 18, scale: 0.96 }
      : phase === "leap"
      ? { x: -8, y: -26, scale: 1.02 }
      : phase === "land"
      ? { x: 0, y: 4, scale: 1 }
      : phase === "walkoff"
      ? { x: 56, y: 0, scale: 1 }
      : { x: 10, y: 0, scale: 1 };

  // Hierarchical skeletal joint angles (in degrees) — 0° points straight down from each joint,
  // so every shoulder, elbow, hip, and knee stays 100% connected at (0,0) in local coords!
  let lArmUpper = 10;
  let lArmFore = -8;
  let rArmUpper = -10;
  let rArmFore = 8;

  let lHip = 4;
  let lKnee = 0;
  let rHip = -4;
  let rKnee = 0;

  if (phase === "crouch") {
    lArmUpper = 22;
    lArmFore = -16;
    rArmUpper = -28;
    rArmFore = 22;
    lHip = 26;
    lKnee = -42;
    rHip = -26;
    rKnee = 42;
  } else if (phase === "leap") {
    lArmUpper = 72;
    lArmFore = 12;
    rArmUpper = -72;
    rArmFore = -12;
    lHip = 24;
    lKnee = -10;
    rHip = -24;
    rKnee = 10;
  } else if (phase === "land") {
    lArmUpper = 20;
    lArmFore = -8;
    rArmUpper = -20;
    rArmFore = 8;
    lHip = 16;
    lKnee = -6;
    rHip = -16;
    rKnee = 6;
  } else if (phase === "walkoff") {
    lArmUpper = -16;
    lArmFore = -12;
    rArmUpper = 14;
    rArmFore = 8;
    lHip = 14;
    lKnee = -8;
    rHip = -14;
    rKnee = 12;
  } else if (isCoveringEyes) {
    // Raise both arms to cover eyes cleanly
    lArmUpper = 136;
    lArmFore = -120;
    rArmUpper = -136;
    rArmFore = 120;
    lHip = 2;
    lKnee = 0;
    rHip = -14;
    rKnee = 26;
  } else if (isPeeking) {
    lArmUpper = 136;
    lArmFore = -120;
    rArmUpper = -26;
    rArmFore = 35;
    lHip = 2;
    lKnee = 0;
    rHip = -14;
    rKnee = 26;
  } else {
    // Cool crossed-arms, crossed-ankle lean stance
    lArmUpper = -24;
    lArmFore = -86;
    rArmUpper = 24;
    rArmFore = 86;
    lHip = 3;
    lKnee = -2;
    rHip = 16; // crosses cleanly in front of left leg
    rKnee = -26;
  }

  // Briefcase motion (drops on crouch/leap, rests on floor, picked up on walkoff)
  const briefcaseAnim =
    phase === "crouch"
      ? { x: 132, y: 234, opacity: 1, scale: 1 }
      : phase === "leap"
      ? { x: 144, y: 244, opacity: 1, scale: 0.95 }
      : phase === "land"
      ? { x: 144, y: 244, opacity: 0.85, scale: 0.92 }
      : phase === "walkoff"
      ? { x: 136, y: 170, opacity: 1, scale: 1 }
      : { x: 144, y: 244, opacity: 0, scale: 0.85 };

  return (
    <div className="relative w-[180px] sm:w-[200px] h-[275px] sm:h-[300px] shrink-0 select-none pointer-events-none flex items-end justify-center">
      <svg viewBox="0 0 210 290" className="w-full h-full overflow-visible">
        <defs>
          <radialGradient id="floorShadow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(68, 22, 4, 0.42)" />
            <stop offset="100%" stopColor="rgba(68, 22, 4, 0)" />
          </radialGradient>
          <linearGradient id="blazerGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#d8dce2" />
            <stop offset="55%" stopColor="#b4bac4" />
            <stop offset="100%" stopColor="#8d939e" />
          </linearGradient>
          <linearGradient id="pantsGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#262930" />
            <stop offset="50%" stopColor="#14161a" />
            <stop offset="100%" stopColor="#090a0c" />
          </linearGradient>
          <linearGradient id="skinGrad" x1="0" y1="0" x2="0.8" y2="1">
            <stop offset="0%" stopColor="#ffe0c8" />
            <stop offset="100%" stopColor="#ebb896" />
          </linearGradient>
          <linearGradient id="hairGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#f9d26b" />
            <stop offset="60%" stopColor="#dfa63c" />
            <stop offset="100%" stopColor="#b97f21" />
          </linearGradient>
          <linearGradient id="caseGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#7a4427" />
            <stop offset="100%" stopColor="#4c2612" />
          </linearGradient>
        </defs>

        {/* Ground Shadow */}
        <motion.ellipse
          cx="92"
          cy="272"
          rx={phase === "leap" ? 28 : 42}
          ry="7.5"
          fill="url(#floorShadow)"
          animate={{ x: stageTransform.x }}
          transition={{ type: "spring", stiffness: 160, damping: 18 }}
        />

        {/* Briefcase */}
        <motion.g
          animate={briefcaseAnim}
          transition={{ type: "spring", stiffness: 170, damping: 18 }}
        >
          <ellipse cx="18" cy="28" rx="18" ry="4" fill="rgba(60, 18, 4, 0.25)" />
          <path
            d="M11 0 C11 -7, 25 -7, 25 0"
            fill="none"
            stroke="#3d1d0c"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <rect x="0" y="0" width="36" height="26" rx="4" fill="url(#caseGrad)" />
          <path d="M0 9 Q18 13 36 9" stroke="#361808" strokeWidth="1.5" fill="none" />
          <rect x="15.5" y="8" width="5" height="4" rx="1" fill="#f3c669" />
        </motion.g>

        {/* Articulated Character Root */}
        <motion.g
          animate={{
            x: stageTransform.x,
            y: stageTransform.y,
            scale: stageTransform.scale,
            ...(hasError ? { rotate: [0, -3, 3, -2, 2, 0] } : {}),
          }}
          transition={
            phase === "walkoff"
              ? { duration: 0.65, ease: "easeInOut" }
              : { type: "spring", stiffness: 150, damping: 16 }
          }
          style={{ transformOrigin: "92px 240px" }}
        >
          {/* LEFT LEG anchored at hip (79, 170) */}
          <g transform="translate(79, 170)">
            <motion.g
              animate={{ rotate: phase === "walkoff" ? [14, -14, 14] : lHip }}
              transition={
                phase === "walkoff"
                  ? { duration: 0.35, repeat: Infinity }
                  : { type: "spring", stiffness: 170, damping: 17 }
              }
              style={{ transformOrigin: "0px 0px" }}
            >
              {/* Thigh */}
              <rect x="-8" y="-4" width="16" height="48" rx="8" fill="url(#pantsGrad)" />
              {/* Knee joint at (0, 42) */}
              <g transform="translate(0, 42)">
                <motion.g
                  animate={{ rotate: lKnee }}
                  transition={{ type: "spring", stiffness: 170, damping: 17 }}
                  style={{ transformOrigin: "0px 0px" }}
                >
                  <rect x="-7.5" y="-4" width="15" height="48" rx="7" fill="url(#pantsGrad)" />
                  {/* White Sneaker */}
                  <path d="M-11 41 C-13 49, 10 50, 12 44 L9 39 Z" fill="#f8fafc" />
                  <path d="M-11 46 L11 46" stroke="#cbd5e1" strokeWidth="1.8" />
                </motion.g>
              </g>
            </motion.g>
          </g>

          {/* RIGHT LEG anchored at hip (103, 170) */}
          <g transform="translate(103, 170)">
            <motion.g
              animate={{ rotate: phase === "walkoff" ? [-14, 14, -14] : rHip }}
              transition={
                phase === "walkoff"
                  ? { duration: 0.35, repeat: Infinity }
                  : { type: "spring", stiffness: 170, damping: 17 }
              }
              style={{ transformOrigin: "0px 0px" }}
            >
              {/* Thigh */}
              <rect x="-8" y="-4" width="16" height="48" rx="8" fill="url(#pantsGrad)" />
              {/* Knee joint at (0, 42) */}
              <g transform="translate(0, 42)">
                <motion.g
                  animate={{ rotate: rKnee }}
                  transition={{ type: "spring", stiffness: 170, damping: 17 }}
                  style={{ transformOrigin: "0px 0px" }}
                >
                  <rect x="-7.5" y="-4" width="15" height="48" rx="7" fill="url(#pantsGrad)" />
                  {/* White Sneaker */}
                  <path d="M-9 39 L-12 44 C-10 50, 13 49, 11 41 Z" fill="#ffffff" />
                  <path d="M-11 46 L11 46" stroke="#cbd5e1" strokeWidth="1.8" />
                </motion.g>
              </g>
            </motion.g>
          </g>

          {/* Torso: White Shirt + Grey Blazer */}
          <path
            d="M66 108 C64 98, 118 98, 116 108 L112 175 C112 179, 68 179, 68 175 Z"
            fill="#f1f5f9"
          />
          <path
            d="M64 108 C59 112, 58 145, 62 175 L86 175 L88 112 L78 104 Z"
            fill="url(#blazerGrad)"
          />
          <path
            d="M118 108 C123 112, 124 145, 120 175 L96 175 L94 112 L104 104 Z"
            fill="url(#blazerGrad)"
          />
          <path d="M78 104 L88 134 L79 136 Z" fill="#9ca3af" />
          <path d="M104 104 L94 134 L103 136 Z" fill="#9ca3af" />

          {/* LEFT ARM anchored at shoulder (64, 112) */}
          <g transform="translate(64, 112)">
            <motion.g
              animate={{ rotate: lArmUpper }}
              transition={{ type: "spring", stiffness: 180, damping: 18 }}
              style={{ transformOrigin: "0px 0px" }}
            >
              <rect x="-8" y="-5" width="16" height="34" rx="8" fill="url(#blazerGrad)" />
              {/* Elbow joint at (0, 27) */}
              <g transform="translate(0, 27)">
                <motion.g
                  animate={{ rotate: lArmFore }}
                  transition={{ type: "spring", stiffness: 180, damping: 18 }}
                  style={{ transformOrigin: "0px 0px" }}
                >
                  <rect x="-7.5" y="-5" width="15" height="30" rx="7.5" fill="url(#blazerGrad)" />
                  <circle cx="0" cy="26" r="6.5" fill="url(#skinGrad)" />
                </motion.g>
              </g>
            </motion.g>
          </g>

          {/* RIGHT ARM anchored at shoulder (118, 112) */}
          <g transform="translate(118, 112)">
            <motion.g
              animate={{ rotate: rArmUpper }}
              transition={{ type: "spring", stiffness: 180, damping: 18 }}
              style={{ transformOrigin: "0px 0px" }}
            >
              <rect x="-8" y="-5" width="16" height="34" rx="8" fill="url(#blazerGrad)" />
              {/* Elbow joint at (0, 27) */}
              <g transform="translate(0, 27)">
                <motion.g
                  animate={{ rotate: rArmFore }}
                  transition={{ type: "spring", stiffness: 180, damping: 18 }}
                  style={{ transformOrigin: "0px 0px" }}
                >
                  <rect x="-7.5" y="-5" width="15" height="30" rx="7.5" fill="url(#blazerGrad)" />
                  <circle cx="0" cy="26" r="6.5" fill="url(#skinGrad)" />
                </motion.g>
              </g>
            </motion.g>
          </g>

          {/* Neck + Head anchored at neck (91, 92) */}
          <rect x="84" y="88" width="14" height="18" rx="6" fill="#e2a884" />
          <g transform="translate(91, 92)">
            <motion.g
              animate={{ rotate: headRotate }}
              transition={{ type: "spring", stiffness: 190, damping: 17 }}
              style={{ transformOrigin: "0px 0px" }}
            >
              <g transform="translate(-91, -92)">
            {/* Ears */}
            <circle cx="67" cy="68" r="5.5" fill="#eab390" />
            <circle cx="115" cy="68" r="5.5" fill="#eab390" />

            {/* Face */}
            <rect x="69" y="42" width="44" height="52" rx="22" fill="url(#skinGrad)" />

            {/* Blonde Beard & Mustache */}
            <path
              d="M70 72 C70 92, 112 92, 112 72 C108 82, 74 82, 70 72 Z"
              fill="url(#hairGrad)"
              opacity="0.92"
            />
            <path
              d="M82 77 Q91 74 100 77"
              stroke="#c98e2b"
              strokeWidth="2.4"
              strokeLinecap="round"
              fill="none"
            />

            {/* Blonde Swept Hair */}
            <path
              d="M67 57 C66 34, 116 32, 115 57 C110 47, 74 47, 67 57 Z"
              fill="url(#hairGrad)"
            />
            <path
              d="M72 44 C78 30, 108 30, 112 45 C100 39, 82 40, 72 44 Z"
              fill="#fadb7d"
            />

            {/* Eyebrows */}
            <path
              d={hasError ? "M77 56 L86 59" : "M77 57 Q81.5 55 86 57"}
              stroke="#a87018"
              strokeWidth="2"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d={hasError ? "M96 59 L105 56" : "M96 57 Q100.5 55 105 57"}
              stroke="#a87018"
              strokeWidth="2"
              strokeLinecap="round"
              fill="none"
            />

            {/* Eyes */}
            <g transform="translate(82, 64)">
              <circle cx="0" cy="0" r="4.5" fill="#ffffff" />
              {blink ? (
                <line x1="-4" y1="0" x2="4" y2="0" stroke="#1e293b" strokeWidth="1.8" strokeLinecap="round" />
              ) : (
                <motion.circle
                  cx={pupilX}
                  cy={pupilY}
                  r="2.3"
                  fill="#1e293b"
                  animate={{ cx: pupilX, cy: pupilY }}
                  transition={{ type: "spring", stiffness: 300, damping: 24 }}
                />
              )}
            </g>
            <g transform="translate(100, 64)">
              <circle cx="0" cy="0" r="4.5" fill="#ffffff" />
              {blink ? (
                <line x1="-4" y1="0" x2="4" y2="0" stroke="#1e293b" strokeWidth="1.8" strokeLinecap="round" />
              ) : (
                <motion.circle
                  cx={pupilX}
                  cy={pupilY}
                  r="2.3"
                  fill="#1e293b"
                  animate={{ cx: pupilX, cy: pupilY }}
                  transition={{ type: "spring", stiffness: 300, damping: 24 }}
                />
              )}
            </g>

            {/* Nose */}
            <path d="M91 64 L92.5 72 L89.5 73" stroke="#d49670" strokeWidth="1.6" fill="none" strokeLinecap="round" />

            {/* Mouth */}
            {hasError ? (
              <path d="M86 83 Q91 79 96 83" stroke="#7c2d12" strokeWidth="1.8" fill="none" strokeLinecap="round" />
            ) : (
              <path d="M86 81 Q91 84.5 96 81" stroke="#8c3b19" strokeWidth="1.8" fill="none" strokeLinecap="round" />
            )}
              </g>
            </motion.g>
          </g>
        </motion.g>
      </svg>
    </div>
  );
}

export default function AnimatedAuthCard({
  mode,
}: {
  mode: "login" | "register";
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, setUser } = useApp();
  const stageRef = useRef<HTMLDivElement>(null);

  const [phase, setPhase] = useState<IntroPhase>("crouch");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [focusField, setFocusField] = useState<FocusField>("idle");
  const [mouseOffset, setMouseOffset] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googleHint, setGoogleHint] = useState(false);

  const rawNext = searchParams.get("next") || "/dashboard";
  const nextUrl =
    rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/dashboard";
  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";

  // Replicate exact video choreography timeline on mount / mode switch:
  // crouch + briefcase -> leap with arms spread -> wide land -> cool arms-crossed lean
  useEffect(() => {
    setPhase("crouch");
    const t1 = setTimeout(() => setPhase("leap"), 320);
    const t2 = setTimeout(() => setPhase("land"), 780);
    const t3 = setTimeout(() => setPhase("lean"), 1180);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [mode]);

  useEffect(() => {
    if (user) {
      router.replace(nextUrl);
    }
  }, [user, nextUrl, router]);

  useEffect(() => {
    if (!googleClientId || typeof window === "undefined") return;
    const renderGoogleBtn = () => {
      const btnEl = document.getElementById("google-signin-btn");
      if (btnEl && window.google?.accounts?.id) {
        btnEl.innerHTML = "";
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          callback: async (resp) => {
            if (!resp.credential) return;
            setBusy(true);
            setError(null);
            try {
              const res = await authGoogle(resp.credential);
              setSuccess(true);
              setPhase("walkoff");
              setUser(res.user, res.token);
              setTimeout(() => router.push(nextUrl), 550);
            } catch (e) {
              setError(e instanceof Error ? e.message : "Google Sign-In failed");
            } finally {
              setBusy(false);
            }
          },
        });
        window.google.accounts.id.renderButton(btnEl, {
          theme: "outline",
          size: "large",
          width: 320,
        });
      }
    };

    if (window.google?.accounts?.id) {
      renderGoogleBtn();
      return;
    }

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = renderGoogleBtn;
    script.onerror = () => setGoogleHint(true);
    document.body.appendChild(script);
    return () => {
      script.remove();
    };
  }, [googleClientId, nextUrl, router, setUser, mode]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
    setMouseOffset({
      x: Math.max(-1, Math.min(1, nx)),
      y: Math.max(-1, Math.min(1, ny)),
    });
  };

  const lookProgress =
    focusField === "name"
      ? Math.min(1, name.length / 22)
      : focusField === "email"
      ? Math.min(1, email.length / 28)
      : 0.5;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res =
        mode === "register"
          ? await authRegister({ name, email, password })
          : await authLogin({ email, password });
      setSuccess(true);
      setPhase("walkoff");
      setUser(res.user, res.token);
      setTimeout(() => router.push(nextUrl), 550);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : mode === "register"
          ? "Registration failed"
          : "Login failed"
      );
    } finally {
      setBusy(false);
    }
  };

  const formReady = phase !== "crouch";

  return (
    <div
      ref={stageRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setMouseOffset({ x: 0, y: 0 })}
      className="flex-1 min-h-[calc(100vh-64px)] flex items-center justify-center p-4 sm:p-8 bg-gradient-to-br from-[#dc6b29] via-[#d26322] to-[#be5217]"
    >
      <div className="w-full max-w-[680px] flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-4">
        {/* Left-Side Animated 3D-Styled Character (matching Visme entrance + lean + walkoff) */}
        <div className="order-2 sm:order-1 -mt-4 sm:mt-8">
          <AnimatedVismeCharacter
            phase={phase}
            focusField={focusField}
            showPassword={showPassword}
            lookProgress={lookProgress}
            mouseOffset={mouseOffset}
            hasError={Boolean(error)}
          />
        </div>

        {/* Center-Right Clean Burnt-Orange Stage Form with White Inputs & Crisp Black CTA */}
        <motion.div
          initial={{ opacity: 0, y: -38 }}
          animate={formReady ? { opacity: 1, y: 0 } : { opacity: 0, y: -38 }}
          transition={{ duration: 0.45, ease: "easeOut" }}
          className="order-1 sm:order-2 w-full max-w-[360px] space-y-4 text-white"
        >
          {/* Mode Switcher */}
          <div className="grid grid-cols-2 rounded-lg bg-black/20 p-1 backdrop-blur-xs border border-white/15">
            <Link
              href={`/login?next=${encodeURIComponent(nextUrl)}`}
              className={`text-center rounded-md py-1.5 text-xs font-bold transition ${
                mode === "login"
                  ? "bg-black text-white shadow-sm"
                  : "text-white/80 hover:text-white"
              }`}
            >
              Sign In
            </Link>
            <Link
              href={`/register?next=${encodeURIComponent(nextUrl)}`}
              className={`text-center rounded-md py-1.5 text-xs font-bold transition ${
                mode === "register"
                  ? "bg-black text-white shadow-sm"
                  : "text-white/80 hover:text-white"
              }`}
            >
              Register Now
            </Link>
          </div>

          <div className="text-center">
            <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-white">
              {mode === "login" ? "Sign In" : "Register Now"}
            </h1>
            <p className="mt-1 text-xs text-white/85">
              {mode === "login"
                ? "Sign in to access DocModify Studio & private Vault."
                : "Create your account to edit PDFs, Word & Docs."}
            </p>
          </div>

          {error && (
            <div className="rounded-lg bg-black/45 border border-white/25 px-3.5 py-2 text-xs font-semibold text-amber-100">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            {mode === "register" && (
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  required
                  value={name}
                  onFocus={() => setFocusField("name")}
                  onBlur={() => setFocusField((f) => (f === "name" ? "idle" : f))}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full Name"
                  className="w-full rounded-md bg-white text-slate-900 placeholder-slate-400 pl-10 pr-3.5 py-2.5 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-black/50"
                />
              </div>
            )}

            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="email"
                required
                value={email}
                onFocus={() => setFocusField("email")}
                onBlur={() => setFocusField((f) => (f === "email" ? "idle" : f))}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email Address"
                className="w-full rounded-md bg-white text-slate-900 placeholder-slate-400 pl-10 pr-3.5 py-2.5 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-black/50"
              />
            </div>

            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={mode === "register" ? 6 : undefined}
                value={password}
                onFocus={() => setFocusField("password")}
                onBlur={() => setFocusField((f) => (f === "password" ? "idle" : f))}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === "register" ? "Password (min 6 chars)" : "Password"}
                className="w-full rounded-md bg-white text-slate-900 placeholder-slate-400 pl-10 pr-10 py-2.5 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-black/50"
              />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setShowPassword((v) => !v)}
                title={showPassword ? "Hide password" : "Show password"}
                className="absolute right-3 top-2.5 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-md bg-[#0a0a0c] hover:bg-black/90 text-white py-2.5 text-xs font-extrabold uppercase tracking-wider shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-55 transition"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : success ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              ) : (
                <ArrowRight className="w-4 h-4" />
              )}
              {mode === "register" ? "CREATE ACCOUNT" : "SIGN IN"}
            </button>
          </form>

          <div className="flex items-center gap-3 text-[11px] text-white/75">
            <div className="flex-1 h-px bg-white/25" />
            <span>or</span>
            <div className="flex-1 h-px bg-white/25" />
          </div>

          {googleClientId ? (
            <div className="space-y-2">
              <div id="google-signin-btn" className="flex justify-center min-h-[42px]" />
              {googleHint && (
                <div className="rounded-lg bg-black/35 border border-white/20 p-2.5 text-[11px] text-white/90">
                  Google Sign-In script was blocked by your browser. Allow{" "}
                  <code>accounts.google.com</code> or use Email &amp; Password above.
                </div>
              )}
            </div>
          ) : (
            <div>
              <button
                type="button"
                onClick={() => setGoogleHint((v) => !v)}
                className="w-full rounded-md bg-white/95 hover:bg-white py-2 px-4 text-xs font-bold text-slate-900 flex items-center justify-center gap-2 cursor-pointer shadow-sm transition"
              >
                <span className="font-black text-sm text-[#d96c2c]">G</span>
                Continue with Google
              </button>
              {googleHint && (
                <div className="mt-2 rounded-lg bg-black/35 border border-white/20 p-2.5 text-[11px] text-white/90">
                  Set <code>NEXT_PUBLIC_GOOGLE_CLIENT_ID</code> &amp; <code>GOOGLE_CLIENT_ID</code> to enable Google OAuth.
                </div>
              )}
            </div>
          )}

          <div className="pt-1 flex items-center justify-center gap-3 text-[11px] text-white/80">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              DocModify Vault Protected
            </span>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
