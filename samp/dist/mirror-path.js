import path from "node:path";
export function resolveMirrorPath(rootInput, input, field = "path") {
    if (typeof rootInput !== "string" || !rootInput.trim()) {
        throw new Error("Source mirror root belum diatur.");
    }
    if (typeof input !== "string" || !input.trim()) {
        throw new Error(`Argumen ${field} harus berupa path string yang tidak kosong.`);
    }
    const root = path.resolve(rootInput);
    const requested = input.trim();
    const resolved = path.resolve(path.isAbsolute(requested) ? requested : path.join(root, requested));
    const relative = path.relative(root, resolved);
    if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
        throw new Error(`Path ${field} berada di luar source mirror yang diizinkan.`);
    }
    return resolved;
}
