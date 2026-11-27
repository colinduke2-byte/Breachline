/**
 * Behavior registry: `kind` → module. One registry per world (passed via `WorldConfig.behaviors`),
 * so tests can register fakes without global state.
 */
import type { BehaviorKind } from '@data/schemas';
import type { AnyBehaviorModule, BehaviorModule, BehaviorState } from './types';

export class BehaviorRegistry {
  private readonly modules = new Map<BehaviorKind, AnyBehaviorModule>();

  /** Register a module. Throws if the kind is already registered. */
  register<K extends BehaviorKind, S extends BehaviorState>(module: BehaviorModule<K, S>): this {
    if (this.modules.has(module.kind))
      throw new Error(`behavior "${module.kind}" already registered`);
    this.modules.set(module.kind, module as unknown as AnyBehaviorModule);
    return this;
  }

  get(kind: BehaviorKind): AnyBehaviorModule | undefined {
    return this.modules.get(kind);
  }

  has(kind: BehaviorKind): boolean {
    return this.modules.has(kind);
  }

  kinds(): BehaviorKind[] {
    return [...this.modules.keys()];
  }
}
