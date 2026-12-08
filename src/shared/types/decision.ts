import type { ContextField } from './release';
import type { EvidenceLink } from './evidence';
import type { ConfluenceList, ConfluenceStructuredMetadata, ConfluenceVersion } from './confluence';

/** A contract for Phase 4; no claim extraction is performed by Phase 2. */
export type DecisionClaim = {
  id: string;
  subject: string;
  predicate: string;
  object: string;
  constraint?: string;
  sourcePageId: string;
  sourceVersion: number;
  confidence: number;
  extractedAt: string;
};

export type ConfluencePage = {
  id: string;
  title: string;
  version: number;
  content: ContextField<string>;
  labels: ContextField<string[]>;
  ownerId: ContextField<string | null>;
  modifiedAt: ContextField<string>;
  classification: 'unverified' | 'explicit-decision' | 'explicit-requirement';
  classificationEvidence: EvidenceLink[];
  evidence: EvidenceLink[];
  structuredMetadata?: ConfluenceStructuredMetadata;
  versions?: ConfluenceList<ConfluenceVersion>;
};

export type DecisionRecord = ConfluencePage & {
  classification: 'explicit-decision';
  status: ContextField<'proposed' | 'accepted' | 'superseded' | 'rejected'>;
  approverIds: ContextField<string[]>;
  claims: ContextField<DecisionClaim[]>;
};

export type RequirementPage = ConfluencePage & { classification: 'explicit-requirement' };
