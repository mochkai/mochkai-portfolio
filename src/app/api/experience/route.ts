import { getRepository } from "@/lib/data";
import { toPublicExperience } from "@/lib/experience";
import { jsonResponse, preflightResponse, withApiErrorHandling } from "@/lib/http/api";

/**
 * Returns work experience, most recent first, redacted with {@link toPublicExperience}: only
 * roles published with `showDates` keep `startDate`/`endDate`; every other entry has no date
 * keys. Each entry has a date-free `current` flag, `featured` and, when set,
 * `companyDescription` and `summary`.
 */
export const GET = withApiErrorHandling(async (request: Request): Promise<Response> => {
  const experience = await getRepository().getExperience();
  return jsonResponse(request, toPublicExperience(experience));
});

/** CORS preflight. */
export const OPTIONS = preflightResponse;
