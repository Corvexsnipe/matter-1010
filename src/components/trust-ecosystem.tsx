"use client";

import { useId, useState, useSyncExternalStore, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { BadgeCheck, BarChart3, Building2, MessageSquare, Pause, Play, ShieldCheck, ThumbsUp, Users } from "lucide-react";
import styles from "./trust-ecosystem.module.css";

type TrustStat = { value: string; label: string; icon: "users" | "businesses" | "shield" | "reviews" };
type TrustStats = readonly [TrustStat, TrustStat, TrustStat];

// Design examples only. Landing supplies existing public counts when available.
const EXAMPLE_STATS: TrustStats = [
  { value: "1K+", label: "Trusted Users", icon: "users" },
  { value: "500+", label: "Businesses", icon: "businesses" },
  { value: "100%", label: "Transparent", icon: "shield" },
];
const STAT_ICONS = { users: Users, businesses: Building2, shield: ShieldCheck, reviews: MessageSquare };

function StarIcon({ size = 16, className, strokeWidth = 1.5, fill = "none" }: { size?: number; className?: string; strokeWidth?: number; fill?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}

const SATELLITES = [
  { Icon: StarIcon, className: "star", duration: 6.4 },
  { Icon: BadgeCheck, className: "verified", duration: 7.2 },
  { Icon: Users, className: "community", duration: 8 },
  { Icon: Building2, className: "business", duration: 7.6 },
  { Icon: BarChart3, className: "analytics", duration: 6.8 },
  { Icon: MessageSquare, className: "comment", duration: 8.6 },
] as const;
const entrance = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: .65 } },
};

function Floating({ children, className, moving, duration = 7, tilt = 0 }: {
  children: ReactNode; className: string; moving: boolean; duration?: number; tilt?: number;
}) {
  return <motion.div className={className} variants={entrance}>
    <motion.div
      className={styles.float}
      animate={{ y: moving ? [0, -7, 0] : 0, rotate: moving ? [tilt, tilt + 1, tilt] : tilt }}
      transition={{ duration: moving ? duration : 0, repeat: moving ? Infinity : 0, ease: "easeInOut" }}
    >{children}</motion.div>
  </motion.div>;
}

function TrustShield() {
  const id = useId();
  return <svg viewBox="0 0 260 300" fill="none" aria-hidden="true" className={styles.shieldSvg}>
    <defs>
      <linearGradient id={`${id}-edge`} x1="25" y1="28" x2="238" y2="269" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FFF4D9" /><stop offset=".2" stopColor="#E9D2A5" />
        <stop offset=".48" stopColor="#B58B50" /><stop offset=".72" stopColor="#F7E4BA" /><stop offset="1" stopColor="#8A622F" />
      </linearGradient>
      <linearGradient id={`${id}-face`} x1="55" y1="30" x2="217" y2="263" gradientUnits="userSpaceOnUse">
        <stop stopColor="#37644E" /><stop offset=".48" stopColor="#123F30" /><stop offset="1" stopColor="#092D22" />
      </linearGradient>
      <linearGradient id={`${id}-shine`} x1="54" y1="35" x2="181" y2="181" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FFF6DD" stopOpacity=".25" /><stop offset="1" stopColor="#FFF6DD" stopOpacity="0" />
      </linearGradient>
    </defs>
    <path d="M139 19C170 42 201 50 242 60V142C242 214 196 265 139 291C82 265 36 214 36 142V60C77 50 108 42 139 19Z" fill="#795B32" />
    <path d="M130 10C162 33 193 41 234 51V133C234 205 187 256 130 282C73 256 26 205 26 133V51C67 41 98 33 130 10Z" fill={`url(#${id}-edge)`} stroke="#F5E5C3" />
    <path d="M130 23C160 44 189 53 222 61V133C222 196 181 244 130 269C79 244 38 196 38 133V61C71 53 100 44 130 23Z" fill={`url(#${id}-face)`} stroke="#876837" strokeWidth="2" />
    <path d="M130 36C156 54 183 63 210 70V134C210 190 174 232 130 256C86 232 50 190 50 134V70C77 63 104 54 130 36Z" stroke="#E9D2A5" strokeOpacity=".35" />
    <path d="M130 24V268C79 243 38 196 38 133V61C71 53 100 44 130 24Z" fill={`url(#${id}-shine)`} />
    <path d="M83 141L117 175L182 105" stroke="#05271D" strokeWidth="23" strokeLinecap="round" strokeLinejoin="round" transform="translate(2 7)" />
    <path d="M83 141L117 175L182 105" stroke={`url(#${id}-edge)`} strokeWidth="21" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M81 136L117 170L179 104" stroke="#FFF1CB" strokeOpacity=".65" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M114 215H146" stroke="#E9D2A5" strokeOpacity=".55" strokeLinecap="round" />
    <circle cx="130" cy="230" r="2" fill="#E9D2A5" />
  </svg>;
}

export function TrustEcosystem({ counts, exampleStats = EXAMPLE_STATS }: {
  counts?: { businesses: number; reviews: number; verified: number } | null;
  exampleStats?: TrustStats;
}) {
  const preference = useReducedMotion();
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  const reduced = mounted && preference === true;
  const [paused, setPaused] = useState(false);
  const moving = mounted && preference === false && !paused;
  const stats: TrustStats = counts ? [
    { value: counts.reviews.toLocaleString("en-US"), label: "Published reviews", icon: "reviews" },
    { value: counts.businesses.toLocaleString("en-US"), label: "Businesses", icon: "businesses" },
    { value: counts.verified.toLocaleString("en-US"), label: "Verified profiles", icon: "shield" },
  ] : exampleStats;

  return <figure className={styles.scene} aria-label="Trust and reviews illustration">
    <motion.div className={styles.canvas} initial="hidden" animate="visible"
      variants={{ visible: { transition: { staggerChildren: .09 } } }}>
      <div className={styles.environment} aria-hidden="true">
        <div className={styles.halo} /><div className={styles.disc} />
        <div className={styles.orbitPlane}>
          <motion.div className={styles.orbit} animate={{ rotate: moving ? 360 : 0 }}
            transition={{ duration: moving ? 55 : 0, repeat: moving ? Infinity : 0, ease: "linear" }}>
            <i /><i />
          </motion.div>
        </div>
        <span className={styles.sparkOne}>✦</span><span className={styles.sparkTwo}>✦</span>
        <span className={styles.particleOne} /><span className={styles.particleTwo} />
        <div className={styles.pedestalShadow} /><div className={styles.pedestal} />
      </div>

      <Floating className={styles.shield} moving={moving} duration={7.5} tilt={8}>
        <TrustShield />
      </Floating>

      {SATELLITES.map(({ Icon, className, duration }) =>
        <Floating key={className} className={`${styles.satellite} ${styles[className]}`} moving={moving} duration={duration}>
          <span className={styles.token} aria-hidden="true"><Icon strokeWidth={1.5} /></span>
        </Floating>)}

      <Floating className={styles.reviewPosition} moving={moving} duration={8.2} tilt={-4}>
        <div className={styles.review}>
          <div className={styles.reviewHeader}>
            <span className={styles.avatar} aria-hidden="true">
              <svg viewBox="0 0 44 44" fill="none"><circle cx="22" cy="22" r="22" fill="#E9D2A5" /><path d="M5 44C6 31 13 28 22 28S38 31 39 44" fill="#28513F" /><path d="M18 26H26V32C23 35 20 35 18 32Z" fill="#B9865E" /><ellipse cx="22" cy="19" rx="9" ry="11" fill="#DDB28A" /><path d="M13 20C7 5 29 2 32 15L28 22V15C23 17 18 14 17 12L14 22Z" fill="#3C3529" /></svg>
            </span>
            <div><strong>Verified User <BadgeCheck size={14} aria-label="Verified" /></strong><span>Customer experience</span></div>
            <span className={styles.sample}>Sample</span>
          </div>
          <div className={styles.stars} aria-label="5 out of 5 stars">
            {Array.from({ length: 5 }, (_, i) => <StarIcon key={i} size={16} fill="#c19856" />)}
          </div>
          <p className={styles.reviewText}>“Excellent platform! Found a great business with genuine reviews.”</p>
          <div className={styles.reviewFooter}><span><ThumbsUp size={12} aria-hidden="true" /> Helpful <b>24</b></span><span>2 days ago</span></div>
        </div>
      </Floating>

      <motion.div className={styles.statistics} variants={entrance} aria-label={counts ? "Platform statistics" : "Illustrative statistics"}>
        {stats.map(({ value, label, icon }) => {
          const Icon = STAT_ICONS[icon];
          return <div key={label} className={styles.stat}><Icon size={16} strokeWidth={1.5} aria-hidden="true" /><strong>{value}</strong><span>{label}</span></div>;
        })}
      </motion.div>
    </motion.div>
    <figcaption className={styles.captionRow}>
      <span>Sample review · {counts ? "Live directory counts" : "Illustrative figures"}</span>
      <button type="button" onClick={() => setPaused(!paused)} aria-pressed={paused} disabled={reduced === true}
        aria-label={paused ? "Resume illustration animation" : "Pause illustration animation"}>
        {paused || reduced ? <Play size={10} aria-hidden="true" /> : <Pause size={10} aria-hidden="true" />}
        {reduced ? "Motion reduced" : paused ? "Resume" : "Pause"}
      </button>
    </figcaption>
  </figure>;
}
