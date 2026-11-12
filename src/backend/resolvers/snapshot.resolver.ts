import { projectFromContext } from '../permissions/accessControl';
import { record, selection } from '../utils/validation';
import { safely } from '../utils/errors';
import { snapshotIdInput } from '../storage/releaseSnapshot';
import type { ReleaseSnapshotService } from '../storage/snapshotService';

type Request = { payload: unknown; context: unknown };

/** The project always comes from Forge's backend context; the payload only selects within it. */
export function createSnapshotHandlers(service: ReleaseSnapshotService) {
  return {
    saveSnapshot: (request: Request) =>
      safely(async () => {
        const projectId = projectFromContext(request.context);
        return service.save(projectId, selection(record(request.payload).release));
      }),
    listSnapshots: (request: Request) =>
      safely(async () => {
        const projectId = projectFromContext(request.context);
        return service.list(projectId, selection(record(request.payload).release));
      }),
    getSnapshot: (request: Request) =>
      safely(async () => {
        const projectId = projectFromContext(request.context);
        const input = record(request.payload);
        return service.view(projectId, selection(input.release), snapshotIdInput(input.snapshotId));
      }),
    compareSnapshot: (request: Request) =>
      safely(async () => {
        const projectId = projectFromContext(request.context);
        const input = record(request.payload);
        return service.compare(
          projectId,
          selection(input.release),
          snapshotIdInput(input.snapshotId),
        );
      }),
    compareSnapshots: (request: Request) =>
      safely(async () => {
        const projectId = projectFromContext(request.context);
        const input = record(request.payload);
        return service.compareSnapshots(
          projectId,
          selection(input.release),
          snapshotIdInput(input.snapshotId),
          snapshotIdInput(input.otherSnapshotId),
        );
      }),
    deleteSnapshot: (request: Request) =>
      safely(async () => {
        const projectId = projectFromContext(request.context);
        const input = record(request.payload);
        return service.remove(
          projectId,
          selection(input.release),
          snapshotIdInput(input.snapshotId),
        );
      }),
  };
}
