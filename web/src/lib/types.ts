// The wire types, generated from argus-mint's pinned schema (`npm run wire:types`), re-exported
// under the names the app uses.
export type {
  BioInfo,
  BioTemplate,
  Capabilities,
  CardDraft,
  CatalogueEntry,
  Challenge,
  CreateDraft,
  DraftDetail,
  DraftList,
  DraftSummary,
  Frame,
  FrameInfo,
  Health,
  PublishResult,
  Ref,
  Review,
  ReviewRequest,
  SampleItem,
  SampleJob,
  SampleJobList,
  SampleRequest,
  Template,
  TemplateCheck,
  TemplateInfo,
  TextEdit,
  FrameLayout,
  LibraryItem,
  LibraryListing,
  LoraChoice,
  LoraOption,
  Sampling,
  SlotLayout,
  AutoCheck,
  Edit,
  TextSlot,
  ProjectChecks,
  ProjectDetail,
  ProjectFile,
  ProjectList,
  ProjectSummary,
  SavedProjectFile,
  TextCheck,
  IdentityCheck,
  Background,
  BackgroundJob,
  BackgroundSet,
  BackgroundSetList,
  Candidate,
  IdentityTrainingView,
  Post,
  ProjectTracker,
  ReadyTeaser,
  ReadyTeasers,
  StepRun,
  TeaserDraftState,
  TeaserFile,
  TeaserProgress,
  TeaserRecord,
  TeaserStages,
  TrainingRecord,
} from "./generated/mint";
import type { CatalogueEntry, DraftSummary } from "./generated/mint";

// Taken from the wire, not written out here, so a status argus-mint adds or drops reaches the app with the pin.
export type DraftStatus = DraftSummary["status"];
export type CatalogueKind = CatalogueEntry["kind"];
export type CatalogueStatus = CatalogueEntry["status"];

/**
 * The wire majors this build understands. argus-mint reports its own in `/health.wire_version`. All 2.0 changes is that a
 * moderator's review must name its image, which assay has done since 1.23, so one build works with a server of either.
 */
export const WIRE_MAJORS: readonly string[] = ["1", "2"];
