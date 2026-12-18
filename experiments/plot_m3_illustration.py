"""Vẽ hình minh họa M3 (báo cáo Mục 3.3) từ results/m3_illustration.json. Chạy sau scripts/m3_illustration.mjs."""
import json, sys
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

out = sys.argv[1] if len(sys.argv) > 1 else 'results/m3_illustration.png'
d = json.load(open('results/m3_illustration.json', encoding='utf-8'))
plt.rcParams.update({'font.family': 'serif', 'font.size': 9})
fig, axes = plt.subplots(1, 2, figsize=(7.4, 3.0))

def panel(ax, key, xlim, ylim, title):
    s = d[key]
    ax.plot(*zip(*s['reference']), '-', color='#bbbbbb', lw=3.2, label='đáp án chuẩn', zorder=1)
    ax.plot(*zip(*s['raw']), '.', color='#444444', ms=2.2, label='nét thô', zorder=2)
    ax.plot(*zip(*s['ma']), '--', color='#1f77b4', lw=1.4, label='M1 (trung bình trượt)', zorder=3)
    ax.plot(*zip(*s['m3']), '-', color='#2ca02c', lw=1.4, label='M3', zorder=4)
    cs = [c for c in s['corners'] if xlim[0] <= c[0] <= xlim[1] and ylim[0] <= c[1] <= ylim[1]]
    if cs: ax.plot(*zip(*cs), 's', mfc='none', mec='#d62728', ms=7, mew=1.3, label='góc ShortStraw', zorder=5)
    ax.set_xlim(*xlim); ax.set_ylim(*ylim); ax.invert_yaxis(); ax.set_aspect('equal')
    ax.set_title(title); ax.set_xlabel('x (điểm ảnh)'); ax.set_ylabel('y (điểm ảnh)')

panel(axes[0], 'corner', (566, 594), (156, 178), '(a) Đỉnh nhọn (phóng to)')
panel(axes[1], 'hook', (320, 395), (425, 465), '(b) Móc nhỏ (phóng to)')
h, l = axes[0].get_legend_handles_labels()
h2, l2 = axes[1].get_legend_handles_labels()
seen = dict(zip(l, h)); seen.update(zip(l2, h2))
fig.legend(seen.values(), seen.keys(), loc='lower center', ncol=5, frameon=False, fontsize=8)
fig.tight_layout(rect=(0, 0.1, 1, 1))
fig.savefig(out, dpi=200)
print('saved', out)
