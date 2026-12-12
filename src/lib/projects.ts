import type { DoorStudy } from "./doorStudies";

export type Project = {
  id: string;
  title: string;
  url: string;
  door: DoorStudy["id"];
  model: string;
};

// Only assigned doors enter the ribbon. To restore Hourglass, assign
// door: "hourglass" to a project here. All studies keep their original GLBs.
export const projects: Project[] = [
  {
    id: "ria",
    title: "Ria (Realtime Input Assistant)",
    url: "https://ria.cool",
    door: "melt",
    model: "ria",
  },
  {
    id: "guanchang",
    title: "Chinese Politics Atlas",
    url: "https://guanchang.me",
    door: "fault",
    model: "chamber",
  },
  {
    id: "phi102",
    title: "Interactive Philosophy Visual Novel",
    url: "https://phi102.c171017.com",
    door: "cloud",
    model: "sowatt",
  },
  {
    id: "manga-lab",
    title: "Manga Lab",
    url: "https://ecs174.c171017.com",
    door: "orbit",
    model: "manga",
  },
  {
    id: "debony",
    title: "Debony — Material Company Homepage",
    url: "https://debony.co",
    door: "seed",
    model: "ceramics",
  },
];
