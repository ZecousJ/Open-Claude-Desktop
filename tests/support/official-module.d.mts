export function shippedModule(name: string): {
  source: string;
  declarations(...names: string[]): string;
};
