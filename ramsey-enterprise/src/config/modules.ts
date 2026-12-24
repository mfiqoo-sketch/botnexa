export type ModuleStatus = "LIVE" | "SCHEDULED";

export interface RamseyModule {
  id: number;
  slug: string;
  name: string;
  shortDesc: string;
  status: ModuleStatus;
}

export const RAMSEY_MODULES: RamseyModule[] = [
  { id: 1, slug: "identity", name: "Identity", shortDesc: "Assistant identity and welcome experience.", status: "LIVE" },
  { id: 2, slug: "chat", name: "Chat", shortDesc: "Conversation workspace and controls.", status: "LIVE" },
  { id: 3, slug: "multimodal", name: "Multimodal", shortDesc: "Text, voice, files, and image understanding.", status: "LIVE" },
  { id: 4, slug: "knowledge", name: "Business Knowledge", shortDesc: "Verified business information and documents.", status: "LIVE" },
  { id: 5, slug: "support", name: "Support Intelligence", shortDesc: "Inquiry triage and human handover.", status: "LIVE" },
  { id: 6, slug: "language", name: "Language", shortDesc: "English and Roman Urdu language behavior.", status: "LIVE" },
  { id: 7, slug: "personality", name: "Personality", shortDesc: "Tone, response length, and instructions.", status: "LIVE" },
  { id: 8, slug: "studio", name: "RAMSEY AI Studio", shortDesc: "Assistant configuration and publishing.", status: "LIVE" },
  { id: 9, slug: "security", name: "Security", shortDesc: "Tenant isolation, access, and audit controls.", status: "LIVE" },
  { id: 10, slug: "analytics", name: "Analytics", shortDesc: "Conversation insights and performance.", status: "LIVE" },
  { id: 11, slug: "embed", name: "Website Integration", shortDesc: "Website widget and domain configuration.", status: "LIVE" },
  { id: 12, slug: "admin", name: "Admin Controls", shortDesc: "Tenant administration and permissions.", status: "LIVE" },
  { id: 13, slug: "rules", name: "Behavior Rules", shortDesc: "Deterministic policy controls and tests.", status: "LIVE" },
  { id: 14, slug: "roadmap", name: "Future Roadmap", shortDesc: "Scheduled capabilities; not available in production.", status: "SCHEDULED" }
];
