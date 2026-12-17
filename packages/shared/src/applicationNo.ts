/**
 * Application number format [BR-A4-07]: {MissionCode}/{ServiceCode}/{YYYY}/{6-digit running number}
 * e.g. WAS/CRB/2026/000125. The running number itself is allocated by the API in a transaction.
 */
export function formatApplicationNo(missionCode: string, serviceCode: string, year: number, running: number): string {
  if (!Number.isInteger(running) || running < 1 || running > 999_999) {
    throw new RangeError('Running number must be between 1 and 999999');
  }
  return `${missionCode.toUpperCase()}/${serviceCode.toUpperCase()}/${year}/${String(running).padStart(6, '0')}`;
}

export const APPLICATION_NO_PATTERN = /^[A-Z]{2,5}\/[A-Z]{2,5}\/\d{4}\/\d{6}$/;
