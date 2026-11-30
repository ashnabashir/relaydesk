import type { ResourceDefinition } from "../types.ts";
import { assertDefinitions } from "../definitions.ts";
import { access } from "./access.ts";
import { acquisitions } from "./acquisitions.ts";
import { appraisals } from "./appraisals.ts";
import { cases } from "./cases.ts";
import { decisions } from "./decisions.ts";
import { digitisation } from "./digitisation.ts";
import { documentation } from "./documentation.ts";
import { drills } from "./drills.ts";
import { exhibitions } from "./exhibitions.ts";
import { facilities } from "./facilities.ts";
import { funding } from "./funding.ts";
import { incidents } from "./incidents.ts";
import { insurance } from "./insurance.ts";
import { inventories } from "./inventories.ts";
import { labels } from "./labels.ts";
import { mounts } from "./mounts.ts";
import { packing } from "./packing.ts";
import { pests } from "./pests.ts";
import { policies } from "./policies.ts";
import { programs } from "./programs.ts";
import { provenance } from "./provenance.ts";
import { purchasing } from "./purchasing.ts";
import { research } from "./research.ts";
import { rights } from "./rights.ts";
import { storage } from "./storage.ts";
import { surveys } from "./surveys.ts";
import { training } from "./training.ts";
import { transport } from "./transport.ts";
export const resources: ResourceDefinition[] = [
  access,
  acquisitions,
  appraisals,
  cases,
  decisions,
  digitisation,
  documentation,
  drills,
  exhibitions,
  facilities,
  funding,
  incidents,
  insurance,
  inventories,
  labels,
  mounts,
  packing,
  pests,
  policies,
  programs,
  provenance,
  purchasing,
  research,
  rights,
  storage,
  surveys,
  training,
  transport,
];
assertDefinitions(resources);
