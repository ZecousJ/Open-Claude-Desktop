// The Code parser already has a streaming math block and a matching \] closer.
// The one-line heuristic should only gate expressions with both delimiters on one line.
export function applyDisplayMath(index) {
  const file = "c7b19a753-CUCGTZiX.js";
  const source = index.get(file);
  const opener = String.raw`/^ {0,3}\\\[\s*$/.test(n)?{content:null}:null`;
  const guarded = "r.displayOneLineGate(i[1])?{content:i[1].trim()}:null:!r&&" + opener;
  if (!source || source.split(guarded).length !== 2)
    throw Error("The Code display math parser changed.");
  index.set(file, source.replace(guarded, guarded.replace("!r&&", "")));
}
