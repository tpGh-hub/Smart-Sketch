"""Polyline simplification and cubic fitting from the team implementation."""

import numpy as np


def clean(p):
    p = np.asarray(p, dtype=float)
    if p.ndim != 2 or p.shape[1] != 2 or not np.isfinite(p).all():
        raise ValueError("Expected finite Nx2 coordinates")
    return (
        p[np.r_[True, np.linalg.norm(np.diff(p, axis=0), axis=1) > 1e-10]]
        if len(p)
        else p
    )


def unit(v):
    n = np.linalg.norm(v)
    return v / n if n > 1e-12 else np.array([1.0, 0.0])


def distances(p, a, b):
    v = b - a
    t = np.clip((p - a) @ v / max(v @ v, 1e-24), 0, 1)
    return np.linalg.norm(p - a - t[:, None] * v, axis=1)


def rdp(p, eps):
    if eps <= 0:
        raise ValueError("eps must be positive in coordinate units")
    p = clean(p)
    if len(p) < 3:
        return p
    keep = {0, len(p) - 1}
    stack = [(0, len(p) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        d = distances(p[a + 1 : b], p[a], p[b])
        k = a + 1 + int(np.argmax(d))
        if d.max() > eps:
            keep.add(k)
            stack.extend([(a, k), (k, b)])
    return p[sorted(keep)]


def bez(c, u):
    u = np.asarray(u)
    return (
        (1 - u)[..., None] ** 3 * c[0]
        + 3 * ((1 - u) ** 2 * u)[..., None] * c[1]
        + 3 * ((1 - u) * u**2)[..., None] * c[2]
        + u[..., None] ** 3 * c[3]
    )


def fit_cubic(p, eps):
    """Returns (control points, assigned max error, sample count) per segment.
    eps is a distance, never a squared distance. No corner pre-split is applied.
    Stack replaces recursion. Adjacent fits share a tangent (G1, not C1).
    """
    if eps <= 0:
        raise ValueError("eps must be positive")
    p = clean(p)
    if len(p) < 2:
        return []
    stack = [(p, unit(p[1] - p[0]), unit(p[-2] - p[-1]))]
    out = []
    while stack:
        q, tl, tr = stack.pop()
        if len(q) == 2:
            d = np.linalg.norm(q[-1] - q[0]) / 3
            out.append((np.array([q[0], q[0] + d * tl, q[-1] + d * tr, q[-1]]), 0.0, 2))
            continue
        u = np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
        u /= u[-1]
        best = None
        for iteration in range(5):
            b1, b2 = 3 * (1 - u) ** 2 * u, 3 * (1 - u) * u * u
            A = np.stack([b1[:, None] * tl, b2[:, None] * tr], axis=2).reshape(-1, 2)
            base = bez(np.array([q[0], q[0], q[-1], q[-1]]), u)
            alpha = np.linalg.lstsq(A, (q - base).reshape(-1), rcond=None)[0]
            length = np.linalg.norm(q[-1] - q[0])
            if np.any(alpha <= max(1e-6 * length, 1e-12)):
                alpha[:] = length / 3
            c = np.array([q[0], q[0] + alpha[0] * tl, q[-1] + alpha[1] * tr, q[-1]])
            residual = np.linalg.norm(bez(c, u) - q, axis=1)
            error = float(residual.max())
            if best is None or error < best[0]:
                best = (error, c.copy(), residual.copy())
            if error <= eps:
                out.append((c, error, len(q)))
                break
            if error > 2 * eps or iteration == 4:
                break
            # Newton update of point parameters, with monotonicity guard.
            d1 = 3 * np.diff(c, axis=0)
            d2 = 2 * np.diff(d1, axis=0)
            v = (
                (1 - u)[:, None] ** 2 * d1[0]
                + 2 * ((1 - u) * u)[:, None] * d1[1]
                + u[:, None] ** 2 * d1[2]
            )
            w = (1 - u)[:, None] * d2[0] + u[:, None] * d2[1]
            delta = bez(c, u) - q
            den = np.sum(v * v + delta * w, axis=1)
            step = np.divide(
                np.sum(delta * v, axis=1),
                den,
                out=np.zeros_like(den),
                where=np.abs(den) > 1e-12,
            )
            un = np.clip(u - step, 0, 1)
            un[0], un[-1] = 0, 1
            if np.any(np.diff(un) <= 0):
                break
            u = un
        if error <= eps:
            continue
        error, c, residual = best
        k = 1 + int(np.argmax(residual[1:-1]))
        tc = unit(q[k - 1] - q[k + 1])
        stack.append((q[k:], -tc, tr))
        stack.append((q[: k + 1], tl, tc))
    return out


def point_to_poly(p, q):
    if len(q) == 1:
        return np.linalg.norm(p - q[0], axis=1)
    out = np.full(len(p), np.inf)
    for a, b in zip(q[:-1], q[1:]):
        out = np.minimum(out, distances(p, a, b))
    return out
