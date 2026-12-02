import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

interface DecoderWorker extends Worker {
  _callbacks: Record<string, { reject(reason: unknown): void }>;
}

/** Internal shapes are pinned to the installed Three r187 implementation. */
interface DracoInternals {
  workerPool: DecoderWorker[];
  _initDecoder(): Promise<void>;
  _getWorker(taskID: number, taskCost: number): Promise<DecoderWorker>;
}
const implementation = DRACOLoader.prototype as unknown as DracoInternals;

/** r187's dispose alone neither rejects tasks nor guards late decoder initialization. */
export class ManagedDracoLoader extends DRACOLoader {
  private stopped = false;
  private readonly observedWorkers = new WeakSet<DecoderWorker>();

  override preload(): this {
    // GLTFLoader calls preload without observing its initialization promise.
    // Initialize lazily through decodeGeometry instead, whose errors reach parse.
    return this;
  }

  _initDecoder(): Promise<void> {
    if (this.stopped) return Promise.reject(new Error('ModelLoader has been disposed.'));
    return implementation._initDecoder.call(this).then(() => {
      if (this.stopped) {
        // Initialization can create the worker blob URL after the first dispose call.
        super.dispose();
        throw new Error('ModelLoader was disposed during Draco initialization.');
      }
    });
  }

  _getWorker(taskID: number, taskCost: number): Promise<DecoderWorker> {
    if (this.stopped) return Promise.reject(new Error('ModelLoader has been disposed.'));
    return implementation._getWorker.call(this, taskID, taskCost).then((worker) => {
      if (this.stopped) {
        super.dispose();
        throw new Error('ModelLoader was disposed during Draco worker creation.');
      }
      if (!this.observedWorkers.has(worker)) {
        this.observedWorkers.add(worker);
        const fail = (event: Event): void => {
          const error = new Error(event instanceof ErrorEvent ? event.message : 'Draco worker message could not be decoded.');
          for (const callback of Object.values(worker._callbacks)) callback.reject(error);
          worker.terminate();
          const pool = (this as unknown as DracoInternals).workerPool;
          const index = pool.indexOf(worker);
          if (index >= 0) pool.splice(index, 1);
        };
        worker.addEventListener('error', fail, { once: true });
        worker.addEventListener('messageerror', fail, { once: true });
      }
      return worker;
    });
  }

  override dispose(): this {
    if (this.stopped) return this;
    this.stopped = true;
    const error = new Error('ModelLoader was disposed during Draco decoding.');
    const internals = this as unknown as DracoInternals;
    for (const worker of internals.workerPool) {
      for (const callback of Object.values(worker._callbacks)) callback.reject(error);
    }
    super.dispose();
    return this;
  }
}
