"""Stroke filters from the team experiments. AMA is an inspired approximation."""

from typing import Dict, List
import numpy as np

AMA_WINDOW_RULES = [
    (0.006, 13),
    (0.015, 11),
    (0.030, 9),
    (0.060, 7),
    (0.120, 5),
    (float("inf"), 3),
]


def polygon_area(p: np.ndarray) -> float:
    return (
        abs(
            np.dot(p[:, 0], np.roll(p[:, 1], -1))
            - np.dot(p[:, 1], np.roll(p[:, 0], -1))
        )
        / 2.0
    )


def turning_angle(p: np.ndarray, i: int, w: int = 3, closed: bool = False) -> float:
    n = len(p)
    if closed:
        a, b, c = p[(i - w) % n], p[i], p[(i + w) % n]
    else:
        if i - w < 0 or i + w >= n:
            return 0.0
        a, b, c = p[i - w], p[i], p[i + w]
    v1, v2 = b - a, c - b
    den = np.linalg.norm(v1) * np.linalg.norm(v2)
    if den < 1e-10:
        return 0.0
    return float(np.degrees(np.arccos(np.clip(np.dot(v1, v2) / den, -1.0, 1.0))))


def local_curvature(p: np.ndarray, i: int, w: int = 3, closed: bool = False) -> float:
    n = len(p)
    if closed:
        a, b, c = p[(i - w) % n], p[i], p[(i + w) % n]
    else:
        if i - w < 0 or i + w >= n:
            return 0.0
        a, b, c = p[i - w], p[i], p[i + w]
    angle = np.radians(turning_angle(p, i, w, closed))
    denom = 0.5 * (np.linalg.norm(b - a) + np.linalg.norm(c - b))
    return float(angle / max(denom, 1e-9))


def median_filter_1d(x: np.ndarray, window: int = 5) -> np.ndarray:
    radius = window // 2
    out = np.empty_like(x, dtype=float)
    for i in range(len(x)):
        out[i] = np.median(x[max(0, i - radius) : min(len(x), i + radius + 1)])
    return out


def quadratic_smoothing(
    p: np.ndarray,
    lam: float = 80.0,
    anchor_values: Dict[int, np.ndarray] | None = None,
    closed: bool = False,
    area_preserve: bool = False,
) -> np.ndarray:
    """Minimize ||Q-P||^2 + lambda ||D2 Q||^2 with optional hard anchors."""
    n = len(p)
    D = np.zeros((n if closed else n - 2, n), dtype=float)
    for i in range(D.shape[0]):
        j = i if closed else i + 1
        D[i, (j - 1) % n] = 1.0
        D[i, j] = -2.0
        D[i, (j + 1) % n] = 1.0

    A = np.eye(n) + lam * (D.T @ D)
    B = p.copy()
    for index, target in (anchor_values or {}).items():
        k = int(index)
        target = np.asarray(target, dtype=float)
        col = A[:, k].copy()
        B -= np.outer(col, target)
        A[:, k] = 0.0
        A[k, :] = 0.0
        A[k, k] = 1.0
        B[k] = target

    q = np.linalg.solve(A, B)
    if closed and area_preserve:
        # Optional geometric post-correction: preserve the input polygon's area.
        # This is a project-side constraint, not a reproduction of the CCA paper.
        area_in, area_out = polygon_area(p), polygon_area(q)
        if area_out > 1e-9:
            center = q.mean(axis=0)
            q = center + (q - center) * np.sqrt(area_in / area_out)
    return q


def detect_sharp_corners(
    p: np.ndarray, threshold_deg: float = 45.0, w: int = 3
) -> List[int]:
    angles = np.array([turning_angle(p, i, w, False) for i in range(len(p))])
    candidates = np.where(angles >= threshold_deg)[0].tolist()
    # Collapse adjacent detections into one corner candidate.
    groups: List[List[int]] = []
    for i in candidates:
        if not groups or i - groups[-1][-1] > 2:
            groups.append([i])
        else:
            groups[-1].append(i)
    corners = []
    for group in groups:
        corners.append(max(group, key=lambda k: angles[k]))
    return corners


def preliminary_geometry(p: np.ndarray, closed: bool):
    anchors = {} if closed else {0: p[0], len(p) - 1: p[-1]}
    pre = quadratic_smoothing(p, lam=22.0, anchor_values=anchors, closed=closed)
    corners = [] if closed else detect_sharp_corners(pre, threshold_deg=45.0, w=3)
    return pre, corners


def fixed_moving_average(
    p: np.ndarray, window: int = 9, closed: bool = False
) -> np.ndarray:
    n = len(p)
    radius = window // 2
    out = np.empty_like(p)
    for i in range(n):
        if closed:
            idx = [(i + j) % n for j in range(-radius, radius + 1)]
        else:
            idx = np.clip(np.arange(i - radius, i + radius + 1), 0, n - 1)
        out[i] = p[idx].mean(axis=0)
    if not closed:
        out[0], out[-1] = p[0], p[-1]
    return out


def adaptive_moving_average(p: np.ndarray, closed: bool = False):
    """
    AMA-inspired approximation of Kawase et al. (2012).
    The original paper calibrates a curvature -> filter-size lookup table from traced data.
    This experiment uses a smaller hand-tuned table for its synthetic point spacing.
    """
    n = len(p)
    pre, corners = preliminary_geometry(p, closed)
    curvatures = np.array([local_curvature(pre, i, 3, closed) for i in range(n)])
    curvatures = median_filter_1d(curvatures, 5)
    corner_set = set(corners)
    out = np.empty_like(p)

    for i in range(n):
        kappa = curvatures[i]
        window = next(size for limit, size in AMA_WINDOW_RULES if kappa < limit)
        radius = window // 2

        if not closed and i in (0, n - 1):
            out[i] = p[i]
            continue

        indices = list(range(i - radius, i + radius + 1))
        if closed:
            indices = [j % n for j in indices]
        else:
            indices = [j for j in indices if 0 <= j < n]

        # Do not let a moving-average window cross a detected sharp corner.
        if corner_set:
            valid = []
            for j in indices:
                lo, hi = sorted((i, j))
                if not any(lo < corner <= hi for corner in corner_set):
                    valid.append(j)
            indices = valid or [i]

        out[i] = p[indices].mean(axis=0)

    return out, corners


def detect_wave_extrema(
    p: np.ndarray, prominence: float = 7.0, min_distance: int = 12, window: int = 20
) -> List[int]:
    """
    Simple synthetic-wave detail anchors.
    Not a general-purpose extrema detector; use only as an explicit preserve-detail mode.
    """
    y = p[:, 1]
    n = len(y)
    candidates = []
    for i in range(2, n - 2):
        is_max = y[i] > y[i - 1] and y[i] >= y[i + 1]
        is_min = y[i] < y[i - 1] and y[i] <= y[i + 1]
        if not (is_max or is_min):
            continue
        lo, hi = max(0, i - window), min(n, i + window + 1)
        local_baseline = np.median(y[lo:hi])
        score = abs(y[i] - local_baseline)
        if score >= prominence:
            candidates.append((i, score))

    candidates.sort(key=lambda item: item[1], reverse=True)
    selected = []
    for candidate in candidates:
        if all(abs(candidate[0] - old[0]) >= min_distance for old in selected):
            selected.append(candidate)
    return sorted(item[0] for item in selected)


def feature_aware_smoothing(
    p: np.ndarray, case_name: str, closed: bool = False, lam: float = 80.0
):
    pre, corners = preliminary_geometry(p, closed)
    anchors: Dict[int, np.ndarray] = {}

    if not closed:
        anchors[0] = p[0]
        anchors[len(p) - 1] = p[-1]
        for index in corners:
            anchors[index] = pre[index]

        detail_anchors = []
        if case_name == "Nét lượn sóng":
            detail_anchors = detect_wave_extrema(pre)
            for index in detail_anchors:
                anchors[index] = pre[index]
    else:
        detail_anchors = []

    q = quadratic_smoothing(
        p, lam=lam, anchor_values=anchors, closed=closed, area_preserve=closed
    )
    return q, corners, detail_anchors
