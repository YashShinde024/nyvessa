import { TransactionType } from '../../types';
import { ConfidenceLevel } from './types';
import { reasonDirection } from '../direction/directionReasoner';

export interface TypeDetectionResult {
  type: TransactionType;
  confidence: ConfidenceLevel;
}

/**
 * Shared-text direction detection — thin adapter over the SINGLE authoritative
 * reasoner (domain/direction/directionReasoner.ts). All ingestion paths
 * (shared text, screenshot OCR, gallery, camera, PDF, statement) converge on
 * reasonDirection; this adapter only maps its verdict onto the legacy
 * TransactionType shape (which has no 'unknown'):
 *   unknown → { type: 'expense', confidence: 'unknown' }
 * i.e. an editable expense pre-select that Review must confirm — never a
 * silent persist, and never income.
 */
export function detectTransactionType(text: string): TypeDetectionResult {
  const ev = reasonDirection(text || '');
  if (ev.direction === 'transfer') return { type: 'transfer', confidence: 'high' };
  if (ev.direction === 'income') return { type: 'income', confidence: 'high' };
  if (ev.direction === 'expense') return { type: 'expense', confidence: 'high' };
  return { type: 'expense', confidence: 'unknown' };
}
