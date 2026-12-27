export function isExplicitDeletionConfirmation(message: string) {
  return /^(?:yes|yeah|yep|confirm|confirmed|go ahead|do it|please do|yes, please|yes, delete it|delete it)[.! ]*$/i.test(
    message.trim(),
  );
}
