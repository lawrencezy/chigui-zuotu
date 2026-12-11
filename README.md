# 尺规作图搜索器

**在线使用：<https://lawrencezy.github.io/chigui-zuotu/>**

写下已知条件和要作的图形，程序逐层穷举每一条能画的直线和圆，找出**步数最少**的尺规作图方法，再在画板上一步步画给你看。

纯前端，整个工具就是一个网页文件。下载 [`docs/index.html`](docs/index.html)，用浏览器直接打开，不联网也能用。

*A brute-force ruler-and-compass construction solver (Euclidea-style). Describe the given points, lines and circles and the target; it finds every shortest construction by iterative deepening and animates it step by step. One self-contained HTML file, no dependencies.*

## 能做什么

- 14 道预设题：线段的垂直平分线、中点、等边三角形、过直线外一点或线上一点作垂线、角平分线、平行线、圆的切线、圆内接正三角形、找圆心、三角形外接圆、以线段为边作正方形、三角形内切圆。
- 自己出题：已知点、线段、直线、射线、圆；目标可以是直线、圆或点。
- 只用直线和圆时，步数就是欧几里得步数（Euclidea 中的 E）；启用中垂线、垂线、平行线、角平分线、圆规移距后，相当于 Euclidea 中的 L 步数。
- 找出最少步数下的全部作法（最多 200 种），逐步动画演示，可平移、缩放。
- 每个作法都会在随机挪动已知点后重放三次：仍然命中目标的标为“挪动已知点后仍成立”，否则标为“只对这组坐标成立”。

## 速度

在桌面浏览器里实测：

| 题目 | 工具 | 最少步数 | 用时 |
|---|---|---|---|
| 以线段为边作正方形 | 只用直线和圆 | 8 | 0.2 秒 |
| 三角形外接圆 | 只用直线和圆 | 7 | 1.3 秒 |
| 过圆外一点作切线 | 只用直线和圆 | 5 | 0.1 秒 |
| 三角形内切圆 | 加角平分线、垂线 | 4 | 不到 0.1 秒 |

暴力搜索的工作量随步数指数增长，超过 8 步左右会明显变慢；搜索中可以随时停止，进度条会显示每一层检查了多少个局面。

## 题目写法

每行一句，`#` 后面是注释：

```text
A = (0.2, -0.5)        已知点，作图时可以用
let M = mid(A, B)      辅助点，只用来描述目标，作图时不能用
segment A B            已知线段（也可写 line、ray）
circle O A             已知圆：圆心 O，经过 A
circle O r=1.5         已知圆：给定半径
target line P Q        目标直线（segment 同义）
target circle O A      目标圆
target point M         目标点
```

函数：`mid` 中点，`along(A,B,t)` 按比例取点，`rot(P,O,角度)` 旋转，`scale(P,O,k)` 位似，`refl(P,A,B)` 对称，`foot(P,A,B)` 垂足，`inter(A,B,C,D)` 直线交点，`lci`、`cci` 线圆、圆圆交点，`tangent(P,O,A,k)` 切点，`polar(O,r,角度)`，`circumcenter`、`incenter`、`centroid`、`orthocenter`，以及 `dist`、`angle`、`sqrt`、`sin`、`cos`（角度制）。点可以做加减和数乘，如 `P + B - A`；中文关键字“目标”“线段”“直线”“射线”“圆”“点”“辅助”也能用。

例：以线段 AB 为边作正方形

```text
A = (-0.6, -0.5)
B = (0.6, -0.42)
segment A B
let D = rot(B, A, 90)
let C = rot(A, B, -90)
target segment A D
target segment B C
target segment D C
```

已知点请取不规则的坐标，目标用函数从已知点算出：这样搜到的作法才不会依赖巧合，也才能做“挪动已知点”的复核。

## 搜索方法

1. **逐层枚举**：每一层列出所有能画的图形，即过两点的直线、以一点为圆心并经过另一点的圆，以及启用的其他工具；画上后自动求出与已有图形的全部交点。
2. **迭代加深**：先试 1 步，再试 2 步……最先找到的作法一定步数最少，然后把这一层搜完，列出全部作法。
3. **规范顺序**：互不依赖的几步只是先后不同，只按一种顺序搜，同一组图形不会重复尝试。
4. **下界剪枝**：根据目标还差几条线、目标上已有几个点、圆心是否已经出现，估计至少还需要几步，不够就回头。
5. **必经点**：目标圆的圆心或目标点还差 k 条线经过它，而剩余步数刚好够时，下一步必须经过这个点。
6. **最后两步定向**：只尝试能让目标画得出来的落笔。

坐标统一缩放到单位圆附近，按 10⁻⁹ 判断两点重合；超出“搜索范围”（默认是图形的 3 倍）的交点会被忽略，就像 Euclidea 屏幕外的点一样。

## 本地开发

不需要安装任何依赖，有 Node.js 即可：

```bash
node build.js      # 把 src/ 合成单文件 docs/index.html
node test/run.js   # 解出全部预设题，逐个复核每个作法
```

| 文件 | 作用 |
|---|---|
| `src/engine.js` | 搜索引擎：几何计算、迭代加深、剪枝 |
| `src/dsl.js` | 题目写法的解析与坐标归一化 |
| `src/verify.js` | 重放作法、挪动已知点复核 |
| `src/presets.js` | 预设题 |
| `src/page.html` | 网页界面（画板、控制、步骤说明），搜索在 Web Worker 中运行 |
| `docs/index.html` | 构建结果，GitHub Pages 从 `docs/` 发布 |

## 许可

[MIT](LICENSE)
