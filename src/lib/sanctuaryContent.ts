import { projects } from "./projects";
import { doorStudies } from "./doorStudies";

export const sanctuaryProjects = projects.map(project => {
  const study = doorStudies.find(door => door.id === project.door);
  if (!study) throw new Error(`Missing door for ${project.title}`);
  return { ...project, study };
});

export type SanctuaryProject = (typeof sanctuaryProjects)[number];

export const socialDestinations = {
  github: "https://github.com/C171017",
  linkedin: "https://www.linkedin.com/in/howie-h-a6b065408",
};
