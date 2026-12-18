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
  Music,
  ShieldCheck,
  Sparkles,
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
type IntroPhase = "walkin" | "crouch" | "leap" | "land" | "lean" | "walkoff";
type EmoteMode = "auto" | "walk" | "dance" | "wave" | "celebrate";

function AnimatedVismeCharacter({
  phase,
  emote,
  focusField,
  showPassword,
  lookProgress,
  mouseOffset,
  hasError,
  onCharacterClick,
}: {
  phase: IntroPhase;
  emote: EmoteMode;
  focusField: FocusField;
  showPassword: boolean;
  lookProgress: number;
  mouseOffset: { x: number; y: number };
  hasError: boolean;
  onCharacterClick: () => void;
}) {
  const [blink, setBlink] = useState(false);

  useEffect(() => {
    const id = setInterval(() => {
      setBlink(true);
      setTimeout(() => setBlink(false), 130);
    }, 3400);
    return () => clearInterval(id);
  }, []);

  const privacyActive = phase === "lean" && focusField === "password";
  const isCoveringEyes = privacyActive && !showPassword;
  const isPeeking = privacyActive && showPassword;

  // Emotes apply when settled in lean and not currently in password privacy mode
  const activeEmote: EmoteMode =
    phase === "lean" && !privacyActive && !hasError ? emote : "auto";

  // Pupil tracking inside eyes
  let pupilX = mouseOffset.x * 2.4;
  let pupilY = mouseOffset.y * 1.6;
  if (focusField === "email" || focusField === "name") {
    pupilX = 1.5 + lookProgress * 2.5;
    pupilY = 0.8;
  } else if (isPeeking) {
    pupilX = 2.6;
    pupilY = 1.2;
  } else if (activeEmote === "dance" || activeEmote === "celebrate") {
    pupilX = 0;
    pupilY = -0.8;
  }

  const headRotate =
    phase === "walkin"
      ? 3
      : phase === "crouch"
      ? 8
      : phase === "leap"
      ? -6
      : phase === "walkoff"
      ? 4
      : activeEmote === "dance"
      ? [-8, 8, -8]
      : activeEmote === "wave"
      ? -10
      : activeEmote === "celebrate"
      ? [0, -6, 6, 0]
      : focusField === "email" || focusField === "name"
      ? -4 + lookProgress * 8
      : isCoveringEyes
      ? -8
      : mouseOffset.x * 3;

  // Overall character stage motion
  const stageAnimate =
    phase === "walkin"
      ? { x: [-56, -12], y: [0, -4, 0], scale: 1, rotate: 0 }
      : phase === "crouch"
      ? { x: -12, y: 18, scale: 0.96, rotate: 0 }
      : phase === "leap"
      ? { x: -4, y: -26, scale: 1.02, rotate: 0 }
      : phase === "land"
      ? { x: 4, y: 4, scale: 1, rotate: 0 }
      : phase === "walkoff"
      ? { x: 58, y: [0, -5, 0, -5, 0], scale: 1, rotate: 0 }
      : activeEmote === "dance"
      ? { x: [6, 14, 6], y: [0, -10, 0], scale: 1, rotate: [-3, 3, -3] }
      : activeEmote === "walk"
      ? { x: [2, 16, 2], y: [0, -4, 0, -4, 0], scale: 1, rotate: 0 }
      : activeEmote === "celebrate"
      ? { x: 10, y: [0, -28, 0, -16, 0], scale: 1.02, rotate: [0, -4, 4, 0] }
      : {
          x: 10,
          y: 0,
          scale: 1,
          rotate: hasError ? [0, -3, 3, -2, 2, 0] : 0,
        };

  const stageTransition =
    phase === "walkin"
      ? { duration: 0.65, ease: "easeOut" as const }
      : phase === "walkoff"
      ? { duration: 0.65, ease: "easeInOut" as const }
      : activeEmote === "dance"
      ? { duration: 0.72, repeat: Infinity, ease: "easeInOut" as const }
      : activeEmote === "walk"
      ? { duration: 1.3, repeat: Infinity, ease: "easeInOut" as const }
      : activeEmote === "celebrate"
      ? { duration: 1.1, repeat: Infinity, ease: "easeInOut" as const }
      : { type: "spring" as const, stiffness: 150, damping: 16 };

  // Continuous Bezier limb keyframes (every pose keeps exact M Q format for 60fps morphing)
  let leftArmD: string | string[] = "M 67 110 Q 58 142 98 140";
  let leftHandX: number | number[] = 98;
  let leftHandY: number | number[] = 140;
  let rightArmD: string | string[] = "M 115 110 Q 124 142 84 142";
  let rightHandX: number | number[] = 84;
  let rightHandY: number | number[] = 142;

  let leftLegD: string | string[] = "M 79 172 Q 78 216 78 258";
  let leftFootX: number | number[] = 78;
  let leftFootY: number | number[] = 258;
  let leftFootRot: number | number[] = 0;

  let rightLegD: string | string[] = "M 103 172 Q 92 216 75 256";
  let rightFootX: number | number[] = 75;
  let rightFootY: number | number[] = 256;
  let rightFootRot: number | number[] = -6;

  if (phase === "walkin" || phase === "walkoff" || activeEmote === "walk") {
    leftArmD = [
      "M 67 110 Q 56 138 78 160",
      "M 67 110 Q 58 140 50 164",
      "M 67 110 Q 56 138 78 160",
    ];
    leftHandX = [78, 50, 78];
    leftHandY = [160, 164, 160];

    rightArmD = [
      "M 115 110 Q 126 140 124 166",
      "M 115 110 Q 122 138 112 162",
      "M 115 110 Q 126 140 124 166",
    ];
    rightHandX = [124, 112, 124];
    rightHandY = [166, 162, 166];

    leftLegD = [
      "M 79 172 Q 66 216 62 258",
      "M 79 172 Q 86 216 96 258",
      "M 79 172 Q 66 216 62 258",
    ];
    leftFootX = [62, 96, 62];
    leftFootY = [258, 258, 258];
    leftFootRot = [6, -6, 6];

    rightLegD = [
      "M 103 172 Q 112 216 122 258",
      "M 103 172 Q 92 216 84 258",
      "M 103 172 Q 112 216 122 258",
    ];
    rightFootX = [122, 84, 122];
    rightFootY = [258, 258, 258];
    rightFootRot = [-6, 6, -6];
  } else if (phase === "crouch") {
    leftArmD = "M 67 110 Q 55 138 64 166";
    leftHandX = 64;
    leftHandY = 166;
    rightArmD = "M 115 110 Q 128 138 124 164";
    rightHandX = 124;
    rightHandY = 164;

    leftLegD = "M 79 172 Q 58 208 72 246";
    leftFootX = 72;
    leftFootY = 246;
    leftFootRot = -6;
    rightLegD = "M 103 172 Q 124 208 112 246";
    rightFootX = 112;
    rightFootY = 246;
    rightFootRot = 6;
  } else if (phase === "leap") {
    leftArmD = "M 67 110 Q 42 98 24 88";
    leftHandX = 24;
    leftHandY = 88;
    rightArmD = "M 115 110 Q 140 98 158 88";
    rightHandX = 158;
    rightHandY = 88;

    leftLegD = "M 79 172 Q 66 216 56 254";
    leftFootX = 56;
    leftFootY = 254;
    leftFootRot = -12;
    rightLegD = "M 103 172 Q 116 216 126 254";
    rightFootX = 126;
    rightFootY = 254;
    rightFootRot = 12;
  } else if (phase === "land") {
    leftArmD = "M 67 110 Q 54 138 50 166";
    leftHandX = 50;
    leftHandY = 166;
    rightArmD = "M 115 110 Q 128 138 132 166";
    rightHandX = 132;
    rightHandY = 166;

    leftLegD = "M 79 172 Q 70 216 64 258";
    leftFootX = 64;
    leftFootY = 258;
    leftFootRot = -4;
    rightLegD = "M 103 172 Q 112 216 118 258";
    rightFootX = 118;
    rightFootY = 258;
    rightFootRot = 4;
  } else if (isCoveringEyes) {
    leftArmD = "M 67 110 Q 46 92 80 65";
    leftHandX = 80;
    leftHandY = 65;
    rightArmD = "M 115 110 Q 136 92 102 65";
    rightHandX = 102;
    rightHandY = 65;
  } else if (isPeeking) {
    leftArmD = "M 67 110 Q 46 92 80 65";
    leftHandX = 80;
    leftHandY = 65;
    rightArmD = "M 115 110 Q 128 136 106 144";
    rightHandX = 106;
    rightHandY = 144;
  } else if (activeEmote === "dance") {
    // Rhythmic disco/grooving arm & foot dance!
    leftArmD = [
      "M 67 110 Q 44 96 34 72",
      "M 67 110 Q 52 138 86 132",
      "M 67 110 Q 44 96 34 72",
    ];
    leftHandX = [34, 86, 34];
    leftHandY = [72, 132, 72];

    rightArmD = [
      "M 115 110 Q 130 138 96 132",
      "M 115 110 Q 138 96 148 72",
      "M 115 110 Q 130 138 96 132",
    ];
    rightHandX = [96, 148, 96];
    rightHandY = [132, 72, 132];

    leftLegD = [
      "M 79 172 Q 68 214 70 256",
      "M 79 172 Q 64 210 62 248",
      "M 79 172 Q 68 214 70 256",
    ];
    leftFootX = [70, 62, 70];
    leftFootY = [256, 248, 256];
    leftFootRot = [0, -14, 0];

    rightLegD = [
      "M 103 172 Q 118 210 120 248",
      "M 103 172 Q 114 214 112 256",
      "M 103 172 Q 118 210 120 248",
    ];
    rightFootX = [120, 112, 120];
    rightFootY = [248, 256, 248];
    rightFootRot = [14, 0, 14];
  } else if (activeEmote === "wave") {
    leftArmD = "M 67 110 Q 54 138 56 164";
    leftHandX = 56;
    leftHandY = 164;

    rightArmD = [
      "M 115 110 Q 138 94 146 62",
      "M 115 110 Q 132 88 128 58",
      "M 115 110 Q 138 94 146 62",
    ];
    rightHandX = [146, 128, 146];
    rightHandY = [62, 58, 62];

    leftLegD = "M 79 172 Q 74 216 74 258";
    leftFootX = 74;
    leftFootY = 258;
    leftFootRot = 0;
    rightLegD = "M 103 172 Q 108 216 108 258";
    rightFootX = 108;
    rightFootY = 258;
    rightFootRot = 0;
  } else if (activeEmote === "celebrate") {
    leftArmD = [
      "M 67 110 Q 44 88 32 54",
      "M 67 110 Q 48 98 42 74",
      "M 67 110 Q 44 88 32 54",
    ];
    leftHandX = [32, 42, 32];
    leftHandY = [54, 74, 54];

    rightArmD = [
      "M 115 110 Q 138 88 150 54",
      "M 115 110 Q 134 98 140 74",
      "M 115 110 Q 138 88 150 54",
    ];
    rightHandX = [150, 140, 150];
    rightHandY = [54, 74, 54];

    leftLegD = [
      "M 79 172 Q 66 216 62 256",
      "M 79 172 Q 62 212 58 248",
      "M 79 172 Q 66 216 62 256",
    ];
    leftFootX = [62, 58, 62];
    leftFootY = [256, 248, 256];
    leftFootRot = [-6, -12, -6];

    rightLegD = [
      "M 103 172 Q 116 216 120 256",
      "M 103 172 Q 120 212 124 248",
      "M 103 172 Q 116 216 120 256",
    ];
    rightFootX = [120, 124, 120];
    rightFootY = [256, 248, 256];
    rightFootRot = [6, 12, 6];
  }

  // Briefcase motion (carried on walkin/walk/walkoff, dropped on crouch/leap)
  const briefcaseAnim =
    phase === "walkin"
      ? { x: [70, 114], y: [172, 168], opacity: 1, scale: 1 }
      : phase === "crouch"
      ? { x: 132, y: 234, opacity: 1, scale: 1 }
      : phase === "leap"
      ? { x: 144, y: 242, opacity: 1, scale: 0.95 }
      : phase === "land"
      ? { x: 144, y: 242, opacity: 0.85, scale: 0.92 }
      : phase === "walkoff"
      ? { x: 154, y: 170, opacity: 1, scale: 1 }
      : activeEmote === "walk"
      ? { x: [130, 124, 130], y: [168, 162, 168], opacity: 1, scale: 1 }
      : { x: 144, y: 242, opacity: 0, scale: 0.85 };

  const isLooping =
    phase === "walkin" ||
    phase === "walkoff" ||
    activeEmote === "walk" ||
    activeEmote === "dance" ||
    activeEmote === "wave" ||
    activeEmote === "celebrate";

  const limbTransition = isLooping
    ? {
        duration:
          activeEmote === "dance"
            ? 0.72
            : activeEmote === "wave"
            ? 0.55
            : activeEmote === "celebrate"
            ? 1.1
            : 0.7,
        repeat: Infinity,
        ease: "easeInOut" as const,
      }
    : { type: "spring" as const, stiffness: 170, damping: 18 };

  return (
    <div
      onClick={onCharacterClick}
      title="Click character to cycle animations!"
      className="relative w-[190px] sm:w-[210px] h-[275px] sm:h-[300px] shrink-0 select-none cursor-pointer flex items-end justify-center"
    >
      {/* Floating Musical Notes when Dancing */}
      {activeEmote === "dance" && (
        <motion.div
          animate={{ y: [0, -14, 0], opacity: [0.6, 1, 0.6] }}
          transition={{ duration: 1.1, repeat: Infinity }}
          className="pointer-events-none absolute top-4 right-5 flex items-center gap-1 text-amber-100/95"
        >
          <Music className="w-4 h-4" />
          <span className="text-xs font-black">♪</span>
        </motion.div>
      )}

      {/* Floating Sparkles when Celebrating */}
      {activeEmote === "celebrate" && (
        <motion.div
          animate={{ scale: [0.9, 1.15, 0.9], opacity: [0.7, 1, 0.7] }}
          transition={{ duration: 0.9, repeat: Infinity }}
          className="pointer-events-none absolute top-3 right-6 text-yellow-200"
        >
          <Sparkles className="w-5 h-5" />
        </motion.div>
      )}

      <svg viewBox="0 0 210 290" className="w-full h-full overflow-visible">
        <defs>
          <radialGradient id="floorShadow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(68, 22, 4, 0.44)" />
            <stop offset="100%" stopColor="rgba(68, 22, 4, 0)" />
          </radialGradient>
          <linearGradient id="blazerGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#d8dce2" />
            <stop offset="55%" stopColor="#b4bac4" />
            <stop offset="100%" stopColor="#8d939e" />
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

        {/* Ground Shadow directly under sneakers (y=267) */}
        <motion.ellipse
          cx="91"
          cy="267"
          rx={phase === "leap" || activeEmote === "celebrate" ? 28 : 42}
          ry="7.5"
          fill="url(#floorShadow)"
          animate={{ x: stageAnimate.x }}
          transition={stageTransition}
        />

        {/* Briefcase */}
        <motion.g
          animate={briefcaseAnim}
          transition={
            activeEmote === "walk"
              ? { duration: 0.7, repeat: Infinity, ease: "easeInOut" }
              : { type: "spring", stiffness: 170, damping: 18 }
          }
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
          animate={stageAnimate}
          transition={stageTransition}
          style={{ transformOrigin: "91px 240px" }}
        >
          {/* Solid Pelvis connecting both hips seamlessly into the torso */}
          <path d="M68 166 L114 166 L112 182 L70 182 Z" fill="#14161a" />

          {/* LEFT LEG */}
          <motion.path
            d={Array.isArray(leftLegD) ? leftLegD[0] : leftLegD}
            fill="none"
            stroke="#15171c"
            strokeWidth="15.5"
            strokeLinecap="round"
            animate={{ d: leftLegD }}
            transition={limbTransition}
          />
          <motion.g
            animate={{ x: leftFootX, y: leftFootY, rotate: leftFootRot }}
            transition={limbTransition}
          >
            <path d="M-10 -2 C-12 7, 10 8, 12 2 L9 -3 Z" fill="#f8fafc" />
            <path d="M-10 4 L11 4" stroke="#cbd5e1" strokeWidth="1.8" />
          </motion.g>

          {/* RIGHT LEG */}
          <motion.path
            d={Array.isArray(rightLegD) ? rightLegD[0] : rightLegD}
            fill="none"
            stroke="#1d2027"
            strokeWidth="15.5"
            strokeLinecap="round"
            animate={{ d: rightLegD }}
            transition={limbTransition}
          />
          <motion.g
            animate={{ x: rightFootX, y: rightFootY, rotate: rightFootRot }}
            transition={limbTransition}
          >
            <path d="M-9 -3 L-12 2 C-10 8, 12 7, 10 -2 Z" fill="#ffffff" />
            <path d="M-10 4 L10 4" stroke="#cbd5e1" strokeWidth="1.8" />
          </motion.g>

          {/* Torso: White Shirt + Grey Blazer */}
          <path
            d="M67 106 C65 98, 117 98, 115 106 L112 174 C112 178, 70 178, 70 174 Z"
            fill="#f1f5f9"
          />
          <path
            d="M64 106 C60 110, 59 144, 63 174 L86 174 L88 110 L78 103 Z"
            fill="url(#blazerGrad)"
          />
          <path
            d="M118 106 C122 110, 123 144, 119 174 L96 174 L94 110 L104 103 Z"
            fill="url(#blazerGrad)"
          />
          <path d="M78 103 L88 133 L79 135 Z" fill="#9ca3af" />
          <path d="M104 103 L94 133 L103 135 Z" fill="#9ca3af" />

          {/* Neck + Head anchored at neck (91, 92) */}
          <rect x="84" y="88" width="14" height="18" rx="6" fill="#e2a884" />
          <g transform="translate(91, 92)">
            <motion.g
              animate={{ rotate: headRotate }}
              transition={
                Array.isArray(headRotate)
                  ? { duration: 0.72, repeat: Infinity, ease: "easeInOut" }
                  : { type: "spring", stiffness: 190, damping: 17 }
              }
              style={{ transformOrigin: "0px 0px" }}
            >
              <g transform="translate(-91, -92)">
                <circle cx="67" cy="68" r="5.5" fill="#eab390" />
                <circle cx="115" cy="68" r="5.5" fill="#eab390" />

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

                <path d="M91 64 L92.5 72 L89.5 73" stroke="#d49670" strokeWidth="1.6" fill="none" strokeLinecap="round" />

                {/* Expressive Mouth */}
                {hasError ? (
                  <path d="M86 83 Q91 79 96 83" stroke="#7c2d12" strokeWidth="1.8" fill="none" strokeLinecap="round" />
                ) : activeEmote === "dance" || activeEmote === "celebrate" ? (
                  <path d="M85 80 Q91 87 97 80 Z" fill="#7c2d12" />
                ) : (
                  <path d="M86 81 Q91 84.5 96 81" stroke="#8c3b19" strokeWidth="1.8" fill="none" strokeLinecap="round" />
                )}
              </g>
            </motion.g>
          </g>

          {/* ARMS */}
          <motion.path
            d={Array.isArray(leftArmD) ? leftArmD[0] : leftArmD}
            fill="none"
            stroke="url(#blazerGrad)"
            strokeWidth="14.5"
            strokeLinecap="round"
            animate={{ d: leftArmD }}
            transition={limbTransition}
          />
          <motion.circle
            cx={Array.isArray(leftHandX) ? leftHandX[0] : leftHandX}
            cy={Array.isArray(leftHandY) ? leftHandY[0] : leftHandY}
            r="6.8"
            fill="url(#skinGrad)"
            animate={{ cx: leftHandX, cy: leftHandY }}
            transition={limbTransition}
          />

          <motion.path
            d={Array.isArray(rightArmD) ? rightArmD[0] : rightArmD}
            fill="none"
            stroke="url(#blazerGrad)"
            strokeWidth="14.5"
            strokeLinecap="round"
            animate={{ d: rightArmD }}
            transition={limbTransition}
          />
          <motion.circle
            cx={Array.isArray(rightHandX) ? rightHandX[0] : rightHandX}
            cy={Array.isArray(rightHandY) ? rightHandY[0] : rightHandY}
            r="6.8"
            fill="url(#skinGrad)"
            animate={{ cx: rightHandX, cy: rightHandY }}
            transition={limbTransition}
          />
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

  const [phase, setPhase] = useState<IntroPhase>("walkin");
  const [emote, setEmote] = useState<EmoteMode>("auto");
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

  // Entrance sequence: walkin -> crouch -> leap -> land -> lean
  useEffect(() => {
    setPhase("walkin");
    const t0 = setTimeout(() => setPhase("crouch"), 650);
    const t1 = setTimeout(() => setPhase("leap"), 1020);
    const t2 = setTimeout(() => setPhase("land"), 1480);
    const t3 = setTimeout(() => setPhase("lean"), 1880);
    return () => {
      clearTimeout(t0);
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
              setTimeout(() => router.push(nextUrl), 600);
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
      setTimeout(() => router.push(nextUrl), 600);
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

  const cycleEmote = () => {
    const order: EmoteMode[] = ["auto", "dance", "walk", "wave", "celebrate"];
    setEmote((prev) => order[(order.indexOf(prev) + 1) % order.length]);
  };

  const formReady = phase !== "walkin" && phase !== "crouch";

  return (
    <div
      ref={stageRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setMouseOffset({ x: 0, y: 0 })}
      className="flex-1 min-h-[calc(100vh-64px)] flex flex-col items-center justify-center p-4 sm:p-8 bg-gradient-to-br from-[#dc6b29] via-[#d26322] to-[#be5217]"
    >
      <div className="w-full max-w-[700px] flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-5">
        {/* Left-Side Animated 3D-Styled Character + Interactive Emote Bar */}
        <div className="order-2 sm:order-1 flex flex-col items-center -mt-3 sm:mt-4">
          <AnimatedVismeCharacter
            phase={phase}
            emote={emote}
            focusField={focusField}
            showPassword={showPassword}
            lookProgress={lookProgress}
            mouseOffset={mouseOffset}
            hasError={Boolean(error)}
            onCharacterClick={cycleEmote}
          />
          <div className="mt-1 flex flex-wrap items-center justify-center gap-1 rounded-full bg-black/20 border border-white/15 px-2 py-1 backdrop-blur-xs">
            {(
              [
                { id: "auto", label: "Chill" },
                { id: "walk", label: "Walk" },
                { id: "dance", label: "Dance" },
                { id: "wave", label: "Wave" },
                { id: "celebrate", label: "Jump" },
              ] as { id: EmoteMode; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setEmote(item.id)}
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold transition cursor-pointer ${
                  emote === item.id
                    ? "bg-black text-white shadow-xs"
                    : "text-white/80 hover:text-white hover:bg-white/10"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Center-Right Clean Burnt-Orange Stage Form */}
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
