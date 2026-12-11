/** Official MasterVLSI social pages. Students open and follow every one before registration continues. */
export const SOCIAL_LINKS = [
  { key: "youtube", label: "YouTube", action: "Subscribe", url: "https://www.youtube.com/@mastervlsi2526?sub_confirmation=1" },
  { key: "facebook", label: "Facebook", action: "Follow", url: "https://www.facebook.com/Mastervlsi/" },
  { key: "instagram", label: "Instagram", action: "Follow", url: "https://www.instagram.com/mastervlsi/" },
  { key: "linkedin", label: "LinkedIn", action: "Follow", url: "https://www.linkedin.com/company/master-vlsi-institute/" },
  { key: "x", label: "Twitter (X)", action: "Follow", url: "https://x.com/intent/follow?screen_name=MasterVlsi" },
  { key: "pinterest", label: "Pinterest", action: "Follow", url: "https://in.pinterest.com/mastervlsi/" },
  { key: "hr_linkedin", label: "HR on LinkedIn", action: "Connect / Follow", url: "https://www.linkedin.com/in/poornima-v-a536a4438/" },
] as const;

export type SocialKey = (typeof SOCIAL_LINKS)[number]["key"];

/** Every page opened and the follow confirmed. */
export const socialDone = (x?: { social?: { opened?: Record<string, string>; confirmed_at?: string } } | null) =>
  Boolean(x?.social?.confirmed_at) && SOCIAL_LINKS.every((l) => x?.social?.opened?.[l.key]);

/** Seconds a page must have been open before the student can say they followed it (time to actually subscribe). */
export const SOCIAL_MIN_SECONDS = 10;
