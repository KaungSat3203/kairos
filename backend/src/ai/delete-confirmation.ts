export type DeletionConfirmation = 'affirmative' | 'negative' | 'ambiguous';

function normalizeConfirmation(message: string) {
  return message
    .trim()
    .toLocaleLowerCase()
    .replace(/[’]/g, "'")
    .replace(/[.!?,]+$/g, '')
    .replace(/\s+/g, ' ');
}

export function classifyDeletionConfirmation(
  message: string,
): DeletionConfirmation {
  const normalized = normalizeConfirmation(message);
  if (
    /^(?:yes|yeah|yep|yup|sure|ok|okay|confirm|confirmed|go ahead|do it|please do|yes please|yes delete it|delete it)$/.test(
      normalized,
    )
  ) {
    return 'affirmative';
  }
  if (
    /^(?:no|nope|nah|cancel|stop|keep|keep it|never mind|nevermind|don't|do not|don't delete it|do not delete it|no thanks)$/.test(
      normalized,
    )
  ) {
    return 'negative';
  }
  return 'ambiguous';
}
