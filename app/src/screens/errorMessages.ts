import { ContentApiError } from '../api/contentClient';
import type { TFunction } from '../i18n/translate';

/** Maps API error codes to localised, user-facing messages (A's `errors.*` keys). */
export function getErrorMessage(error: unknown, t: TFunction): string {
  if (error instanceof ContentApiError) {
    if (error.status === 0) {
      return t('errors.network');
    }
    switch (error.code) {
      case 'UNAUTHORIZED':
        return t('errors.unauthorized');
      case 'FORBIDDEN':
        return t('errors.forbidden');
      case 'NOT_FOUND':
        return t('errors.notFound');
      case 'VALIDATION_ERROR':
        return t('errors.validation');
      case 'RATE_LIMITED':
        return t('errors.rateLimited');
      case 'INVALID_FILE_TYPE':
        return t('errors.invalidFileType');
      case 'FILE_TOO_LARGE':
        return t('errors.fileTooLarge');
      case 'LLM_UNAVAILABLE':
        return t('errors.llmUnavailable');
      case 'SCANNED_PDF_UNSUPPORTED':
        return t('upload.failedBody');
      default:
        return t('errors.unknown');
    }
  }
  return t('errors.network');
}
