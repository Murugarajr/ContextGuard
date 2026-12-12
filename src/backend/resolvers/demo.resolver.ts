import type { ApiResult } from '../../shared/types/api';
import type { DemoCheck, DemoResult } from '../../shared/types/demo';
import { needsConsent } from '../demo/demo.client';
import type { DemoDataService } from '../demo/demoData';
import { projectFromContext } from '../permissions/accessControl';
import { AppError, safely } from '../utils/errors';
import { numericId, record } from '../utils/validation';

type Request = { payload: unknown; context: unknown };

/** Like `safely`, but lets Forge's consent error through so Forge can show its prompt. */
async function withConsent<T>(operation: () => Promise<T>): Promise<ApiResult<T>> {
  let consent: unknown;
  const result = await safely(async () => {
    try {
      return await operation();
    } catch (error) {
      if (!needsConsent(error)) throw error;
      consent = error;
      throw new AppError('PERMISSION_DENIED', 'ContextGuard needs your approval first.');
    }
  });
  if (consent) throw consent;
  return result;
}

/** The project always comes from Forge's backend context, never from the payload. */
export function createDemoHandlers(
  service: DemoDataService,
  log: (line: string) => void = (line) => console.log(line),
) {
  const logResult = (action: 'check' | 'create', result: DemoCheck | DemoResult) =>
    // Closed codes and counts only: no names, keys, IDs or content.
    log(
      JSON.stringify({
        event: 'demo_data',
        action,
        state: result.state,
        ...('reason' in result ? { reason: result.reason } : {}),
        ...('step' in result ? { step: result.step } : {}),
        ...('items' in result ? { items: result.items.length } : {}),
      }),
    );
  return {
    checkDemoData: (request: Request) =>
      withConsent(async () => {
        const projectId = projectFromContext(request.context);
        const result = await service.check(projectId, record(request.context).cloudId);
        logResult('check', result);
        return result;
      }),
    createDemoData: (request: Request) =>
      withConsent(async () => {
        const projectId = projectFromContext(request.context);
        const input = record(request.payload);
        if (input.confirmed !== true)
          throw new AppError('INVALID_INPUT', 'Confirm the demo data before creating it.');
        const spaceId = input.spaceId === undefined ? undefined : numericId(input.spaceId);
        const { accountId } = record(request.context);
        const result = await service.create(
          projectId,
          spaceId,
          typeof accountId === 'string' && accountId ? accountId : undefined,
        );
        logResult('create', result);
        return result;
      }),
  };
}
