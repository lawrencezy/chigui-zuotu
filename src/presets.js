const PRESETS = [
  {
    id: 'pb', name: '线段的垂直平分线', tools: 'E',
    text: `# 已知两点 A、B，作 AB 的垂直平分线
A = (-1, -0.25)
B = (1.1, 0.3)
let M = mid(A, B)
let N = rot(A, M, 90)
target line M N`,
  },
  {
    id: 'mid', name: '线段的中点', tools: 'E',
    text: `# 已知线段 AB，作它的中点
A = (-1, -0.25)
B = (1.1, 0.3)
segment A B
target point mid(A, B)`,
  },
  {
    id: 'eq', name: '等边三角形', tools: 'E',
    text: `# 以线段 AB 为边作等边三角形 ABC
A = (-0.9, -0.35)
B = (0.85, -0.1)
segment A B
let C = rot(B, A, 60)
target segment A C
target segment B C`,
  },
  {
    id: 'perp-out', name: '过直线外一点作垂线', tools: 'E',
    text: `# 已知直线 AB 和直线外一点 P
A = (-1.2, -0.45)
B = (1.25, 0.05)
line A B
P = (0.05, 0.95)
target line P foot(P, A, B)`,
  },
  {
    id: 'perp-on', name: '过直线上一点作垂线', tools: 'E',
    text: `# 已知直线 AB 和直线上一点 P
A = (-1.2, -0.45)
B = (1.25, 0.05)
line A B
P = along(A, B, 0.42)
let Q = rot(B, P, 90)
target line P Q`,
  },
  {
    id: 'abis', name: '角平分线', tools: 'E',
    text: `# 已知 ∠AVB（两条射线），作它的平分线
V = (-1, -0.55)
A = (1.15, -0.3)
B = (0.15, 1.1)
ray V A
ray V B
let D = V + (A - V) / dist(V, A) + (B - V) / dist(V, B)
target line V D`,
  },
  {
    id: 'par', name: '过一点作平行线', tools: 'E',
    text: `# 已知直线 AB 和直线外一点 P，过 P 作 AB 的平行线
A = (-1.1, -0.4)
B = (0.95, -0.15)
line A B
P = (-0.35, 0.75)
let Q = P + B - A
target line P Q`,
  },
  {
    id: 'tan-on', name: '圆上一点的切线', tools: 'E',
    text: `# 已知 ⊙O 和圆上一点 A，作过 A 的切线
O = (-0.2, -0.1)
A = (0.55, 0.45)
circle O A
let T = rot(O, A, 90)
target line A T`,
  },
  {
    id: 'tri-in', name: '圆内接正三角形', tools: 'E',
    text: `# 已知 ⊙O 和圆上一点 A，作以 A 为顶点的内接正三角形
O = (0, 0)
A = (0.3, 0.95)
circle O A
let B = rot(A, O, 120)
let C = rot(A, O, -120)
target segment A B
target segment A C
target segment B C`,
  },
  {
    id: 'center', name: '找圆心', tools: 'E',
    text: `# 已知一个圆和圆上两点 A、B，圆心未知
let O = (0.1, 0.05)
A = polar(O, 1, 205)
B = polar(O, 1, 300)
circle O A
target point O`,
  },
  {
    id: 'tan-out', name: '过圆外一点作切线', tools: 'E',
    text: `# 已知 ⊙O（O、A 已知）和圆外一点 P，作一条切线
O = (-0.45, -0.1)
A = (-0.45, 0.55)
circle O A
P = (1.05, 0.2)
let T = tangent(P, O, A, 1)
target line P T`,
  },
  {
    id: 'circum', name: '三角形的外接圆', tools: 'E',
    text: `# 已知三角形 ABC，作外接圆
A = (-1, -0.5)
B = (1.05, -0.35)
C = (0.2, 0.95)
segment A B
segment B C
segment C A
let O = circumcenter(A, B, C)
target circle O A`,
  },
  {
    id: 'square', name: '以线段为边作正方形', tools: 'E',
    text: `# 以线段 AB 为边作正方形 ABCD
A = (-0.6, -0.5)
B = (0.6, -0.42)
segment A B
let D = rot(B, A, 90)
let C = rot(A, B, -90)
target segment A D
target segment B C
target segment D C`,
  },
  {
    id: 'incircle', name: '三角形的内切圆', tools: 'L',
    text: `# 已知三角形 ABC，作内切圆（默认启用角平分线、垂线等工具）
A = (-1.1, -0.55)
B = (1.1, -0.5)
C = (-0.1, 0.95)
segment A B
segment B C
segment C A
let I = incenter(A, B, C)
let F = foot(I, A, B)
target circle I F`,
  },
];
if (typeof module !== 'undefined') module.exports = PRESETS;
