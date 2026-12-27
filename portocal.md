# 电梯检测后端通信协议

本文档描述本服务对外暴露的 HTTP 通信协议（v1.0.0）。项目总览、环境与启动方式见
[README.md](../README.md)；设计背景与决策见 [实施计划.md](实施计划.md)。

服务地址：`http://<host>:<port>`，默认 `0.0.0.0:8000`（见 `config/config.json` 的
`server` 字段，或环境变量 `ELEVATOR_BACKEND_HOST` / `ELEVATOR_BACKEND_PORT`）。

## 目录

- [0. 接口一览](#0-接口一览)
- [1. 通用约定](#1-通用约定)
  - [1.1 统一响应结构](#11-统一响应结构)
  - [1.2 两个 `message` 的区别](#12-两个-message-的区别)
- [2. 任务标识](#2-任务标识)
- [3. 状态码](#3-状态码)
- [4. 开始任务](#4-开始任务)
- [5. 查看任务状态](#5-查看任务状态)
  - [5.1 单个任务](#51-单个任务)
  - [5.2 全部任务](#52-全部任务)
- [6. 任务详情](#6-任务详情)
  - [6.1 任务 `message` 的取值（按状态与类型）](#61-任务-message-的取值按状态与类型)
  - [6.2 `minicpm` 的 `message` 逐场景清单](#62-minicpm-的-message-逐场景清单)
- [7. 终止任务](#7-终止任务)
- [8. 删除任务](#8-删除任务)
- [9. 结果数据结构](#9-结果数据结构)
- [10. `options` 参数](#10-options-参数)
  - [10.1 `gap_track_tolerance` 怎么理解](#101-gap_track_tolerance-怎么理解)
  - [10.2 `min_track_duration` 怎么理解](#102-min_track_duration-怎么理解)
- [11. `video.uid` 解析规则](#11-videouid-解析规则)

---

## 0. 接口一览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `POST` | `/task/start` | 开始任务 |
| `GET` | `/task/status/{task_id}/{video_id}` | 查看单个任务状态 |
| `GET` | `/task/status` | 查看全部任务状态列表 |
| `GET` | `/task/detail/{task_id}/{video_id}` | 查看任务详情（含结果） |
| `POST` | `/task/terminate/{task_id}/{video_id}` | 终止排队中或正在运行的任务 |
| `POST` | `/task/delete/{task_id}/{video_id}` | 删除任务（运行中会先终止再删除） |
| `GET` | `/` | 服务自检，返回服务名与可用任务类型 |

---

## 1. 通用约定

### 1.1 统一响应结构

所有接口的响应都统一为下面这个结构（HTTP 状态码统一为 `200`）：

```json
{
  "error": true,
  "message": "如果有错，这里包含错误消息",
  "data": {}
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `error` | bool | `true` 表示本次请求失败 |
| `message` | string | 错误消息；成功时一般为空字符串 |
| `data` | object / array / null | 业务数据，不同接口结构不同；出错时为 `null` |

接口约定：

- **业务错误**（任务不存在、视频找不到、重复提交等）返回 HTTP `200` 且 `error=true`。
- **请求体校验失败**（字段缺失/类型错误）同样返回 HTTP `200`，`error=true`，`message`
  中包含 pydantic 的校验信息。
- 仅**未知路由**返回 HTTP `404`。
- 响应里会出现两个 `message`，务必区分，详见 [§1.2](#12-两个-message-的区别)。

### 1.2 两个 `message` 的区别

/task/status 或 /task/detail时，响应里会同时出现两个 `message`，**含义完全不同**：

```json
{
  "error": false,
  "message": "",                    // ← ① data 外的 message：本次请求的结果
  "data": {
    "id": "5",
    "video_id": "22",
    "type": "minicpm",
    "status": 4,
    "message": "任务已终止",         // ← ② data 内的任务 message：该任务自身的执行说明
    "result": null
  }
}
```

| 对比项 | ① data 外的 `message` | ② data 内任务的 `message` |
| --- | --- | --- |
| 归属 | **本次 HTTP 请求** | **该任务本身** |
| 出现位置 | 所有接口 | 仅 `GET /task/status`、`GET /task/status/{task_id}/{video_id}`、`GET /task/detail/{task_id}/{video_id}` |
| 正常时 | 恒为 `""` | 见 [§6.1](#61-任务-message-的取值按状态与类型)、[§6.2](#62-minicpm-的-message-逐场景清单) |
| 异常时 | 说明**这次请求**为什么失败（如参数错、任务不存在） | 说明**这个任务**为什么结束（如失败原因、被终止） |

① data 外 `message` 的取值：

| 场景 | `error` | data 外 `message` |
| --- | --- | --- |
| 开始任务 / 查询状态 / 查询详情 / 终止 / 删除 成功 | `false` | `""` |
| 任务不存在 | `true` | `任务不存在` |
| 视频文件解析失败 | `true` | `未找到视频文件: uid=... path=...` |
| 重复提交正在运行的任务 | `true` | `任务已在进行中` |
| 任务类型不支持 | `true` | `未知任务类型: xxx，可选: ['minicpm', 'yolo']` |
| 终止已完成/失败的任务 | `true` | `任务已结束，无法终止` |
| 终止已终止的任务 | `true` | `任务已处于终止状态` |
| 请求体校验失败（缺字段/类型错） | `true` | pydantic 校验信息 |

② data 内任务 `message` 的取值：[§6.1](#61-任务-message-的取值按状态与类型) 是按状态与
任务类型的总览，[§6.2](#62-minicpm-的-message-逐场景清单) 是 `minicpm` 的逐场景清单。

> 还有一处容易混淆：`POST /task/start`、`POST /task/terminate/...`、
> `POST /task/delete/...` 的 `data` 里同样有一个 `message`，那是**本次操作的动作确认文案**（`任务已开始` /
> `任务已终止` / `任务已终止并删除` / `任务已删除`）。

---

## 2. 任务标识

任务以 `(任务 id, video.id)` 二元组为唯一键：

- `id`：**任务 id**，由调用方提供（`POST /task/start` 请求体的顶层 `id`）。
- `video.id`：**视频记录 id**，由调用方提供。

查询状态与详情时两者必须一起指定。

---

## 3. 状态码

| 状态 | 含义 |
| --- | --- |
| `0` | 排队中 |
| `1` | 进行中 |
| `2` | 完成 |
| `3` | 失败（错误信息见 `message`） |
| `4` | 已终止（被主动终止，`result` 恒为 `null`） |

---

## 4. 开始任务

`POST /task/start`

请求体：

```json
{
  "id": 5,
  "type": "yolo",
  "video": {
    "id": 22,
    "uid": "ddidsfsf-ddf-sds-ddf",
    "path": null,
    "start_time": null
  },
  "options": {
    "detect_fps": 3
  }
}
```

| 字段 | 必填 | 说明                                                                                         |
| --- | --- |--------------------------------------------------------------------------------------------|
| `id` | 是 | 任务 id，int 或 string                                                                         |
| `type` | 是 | 任务类型：`yolo` / `minicpm`                                                                    |
| `video.id` | 是 | 视频 id                                                                                      |
| `video.uid` | 否 | 视频唯一标识，用于在视频根目录下解析文件                                                                       |
| `video.path` | 否 | 视频路径（测试用）；存在时优先于 `uid`                                                                     |
| `video.start_time` | 否 | 视频起始时间，`YYYY/MM/DD HH:MM:SS`；**仅 `minicpm` 使用**，传入后会先添加时间水印到视频再调用minicpm大模型分析视频，不传则直接对原始视频调用minicpm大模型分析 |
| `options` | 否 | 覆盖默认参数，见 [§10](#10-options-参数)                                                             |

成功响应：

```json
{
  "error": false,
  "message": "",
  "data": { "message": "任务已开始" }
}
```

失败响应（示例）：

```json
{ "error": true, "message": "未找到视频文件: uid=xxx path=None", "data": null }
{ "error": true, "message": "未知任务类型: xxx，可选: ['minicpm', 'yolo']", "data": null }
{ "error": true, "message": "任务已在进行中", "data": null }
```

行为说明：

- 同一 `(id, video.id)` **正在运行（排队中/进行中）**时重复提交会被拒绝。
- 同一 `(id, video.id)` **已结束**时再次提交会**重新执行并覆盖**旧结果。

---

## 5. 查看任务状态

### 5.1 单个任务

`GET /task/status/{task_id}/{video_id}`

```json
{
  "error": false,
  "message": "",
  "data": {
    "id": "5",
    "video_id": "22",
    "type": "minicpm",
    "status": 1,
    "message": "",
    "progress": { "current": 32, "total": 100, "stage": "minicpm 分析中 (4/10)" }
  }
}
```

- `data` 内任务的 `message` 描述**该任务本身**（与 `data` 外的 `message` 含义不同，
  见 [§1.2](#12-两个-message-的区别)）：运行/排队中一般为空，失败时为错误原因，
  被终止时为 `任务已终止`。按状态与任务类型的完整取值见
  [§6.1](#61-任务-message-的取值按状态与类型)，`minicpm` 的逐场景清单见
  [§6.2](#62-minicpm-的-message-逐场景清单)。
- `progress` **只在任务进行中（`status=1`）出现**，其余状态一律不返回该字段：

| 任务状态 | 是否带 `progress` | 说明 |
| --- | --- | --- |
| `0` 排队中 | 否 | 尚未开始执行，从未写入过进度 |
| `1` 进行中 | **是** | `yolo` 的 `current`/`total` 为采样帧计数；`minicpm` 为百分比进度（`total` 恒为 `100`）：带 `start_time` 烧录时间水印时 `0~10` 为水印进度、`10~100` 为分析进度，不带水印时 `0~100` 全为分析进度。`stage` 为阶段说明，如 `yolo 检测中` / `minicpm 分析中 (4/10)` / `添加时间水印`。刚启动时可能为 `0/0`、`stage` 为 `启动` |
| `2` 完成 | 否 | 任务收尾时清空 |
| `3` 失败 | 否 | 任务收尾时清空 |
| `4` 已终止 | 否 | 手动终止、删除运行中/排队中的任务、服务重启中断，均在此刻清空 |
- 任务不存在时返回 `{ "error": true, "message": "任务不存在", "data": null }`。

### 5.2 全部任务

`GET /task/status`

```json
{
  "error": false,
  "message": "",
  "data": [
    { "id": "5", "video_id": "22", "type": "yolo", "status": 2, "message": "" },
    {
      "id": "6",
      "video_id": "23",
      "type": "minicpm",
      "status": 1,
      "message": "",
      "progress": { "current": 32, "total": 100, "stage": "minicpm 分析中 (4/10)" }
    }
  ]
}
```

- 列表元素与 [§5.1](#51-单个任务) 的结构**完全一致**（`id` / `video_id` / `type` / `status` /
  `message`），只有**进行中（`status=1`）**的任务额外带 `progress`；`0` 排队中、
  `2` 完成、`3` 失败、`4` 已终止都不带该字段，可直接复用同一套渲染逻辑。
- 列表按任务创建时间升序排列；无任务时 `data` 为 `[]`。

---

## 6. 任务详情

`GET /task/detail/{task_id}/{video_id}`

```json
{
  "error": false,
  "message": "",
  "data": {
    "id": "5",
    "video_id": "22",
    "type": "yolo",
    "status": 2,
    "message": "",
    "result": { "yolo": [] }
  }
}
```

- `status` 为 `0`（排队中）或 `1`（进行中）时，`result` 为 `null`。
- `status` 为 `3`（失败）或 `4`（已终止）时，`result` 为 `null`，具体原因见 `message`。
- `data` 内的 `message` 与 `/task/status` 返回的任务 `message` 一致，都是
  [§1.2](#12-两个-message-的区别) 里的 **②**（不是 `data` 外描述本次请求的 ①）。
- 任务不存在时返回 `{ "error": true, "message": "任务不存在", "data": null }`。

### 6.1 任务 `message` 的取值（按状态与类型）

`message` 描述**任务本身**的执行结果，需与 `status` 配合阅读：`0`/`1` 时恒为 `""`，
只有 `2`/`3`/`4` 才可能非空。

| `status` | `yolo` 的 `message` | `minicpm` 的 `message` |
| --- | --- | --- |
| `0` 排队中 | `""` | `""` |
| `1` 进行中 | `""` | `""` |
| `2` 完成 | 恒为 `""` | 全部分段成功 → `""`；部分分段失败 → 见 [§6.2](#62-minicpm-的-message-逐场景清单) |
| `3` 失败 | 异常原文（如 `YOLO 模型文件不存在: ...`） | 见 [§6.2](#62-minicpm-的-message-逐场景清单) |
| `4` 已终止 | `任务已终止` / `后端重启，任务被中断` | 同左 |

### 6.2 `minicpm` 的 `message` 逐场景清单

除下表列出的场景外，`minicpm` 的 `message` 均为 `""`：

| `status` | `message` | 触发场景 |
| --- | --- | --- |
| `0` 排队中 | `""` | 任务刚创建，尚未执行 |
| `1` 进行中 | `""` | 正在烧录时间水印 / 切分分段 / 逐段推理，进度看 `progress` |
| `2` 完成 | `""` | 全部分段都产出了合法标注，`result.GPT` 为完整标注 |
| `2` 完成 | `部分分段失败(2/10): 第3段推理失败: ...` | 至少 1 段成功且同时有段失败；格式为 `部分分段失败({失败段数}/{总段数}): {错误1}; {错误2}; {错误3}`，最多展示前 3 条；`result.GPT` 只包含成功段的标注 |
| `3` 失败 | `所有分段分析失败: ...` | 所有分段都失败；格式为 `所有分段分析失败: {错误1}; ...; {错误5}`，最多展示前 5 条；无任何错误明细则为 `所有分段分析失败: 未知原因` |
| `3` 失败 | `未在配置中找到可用的 LLM 模型` | `config/config.json` 的 `LLM.models` 为空 |
| `3` 失败 | `模型目录不存在: /path/to/model` | `LLM.models` 中选中的模型目录不存在 |
| `3` 失败 | `添加时间水印失败` | 请求带 `start_time` 且 ffmpeg 烧录时间水印失败（非终止导致） |
| `3` 失败 | `无法获取视频时长: /path/to/video` | 读不到视频时长（如文件损坏） |
| `3` 失败 | `显存不足：llm/minicpmv4.5-awq 需要 10240 MB，卸载 ['yolo'] 后可用显存仅 8000 MB...` | 卸载其它模型腾地方后，可用显存仍不够该模型的 `vram_mb`（模型条目里配置的显存需求） |
| `3` 失败 | 异常原文，如 `CUDA out of memory...` | 模型加载等未归类异常，直接采用 `str(exc)` |
| `4` 已终止 | `任务已终止` | 调用 `/task/terminate/...`、删除运行中/排队中的任务，或执行期间收到终止信号 |
| `4` 已终止 | `后端重启，任务被中断` | 服务重启时把落盘中悬挂的 `0`/`2` 任务标记为已终止 |

「部分分段失败」与「所有分段分析失败」中的错误片段固定为以下几种，`N` 为分段序号
（从 1 开始）：

| 出错环节 | 错误片段 |
| --- | --- |
| ffmpeg 切分 | `第N段切分失败` |
| MiniCPM 推理 | `第N段推理失败: {异常}` |
| 输出解析 | `第N段输出不是有效 JSON` / `第N段 JSON 解析失败` |
| 标注校验 | `第N段校验未通过: {校验说明}` |

判定规则：

- 分段是否失败取决于它有没有产出合法标注：切分、推理、解析、校验任一步失败都会记一条
  错误并跳过该段，因此错误条数 = 失败分段数，且按分段顺序排列。
- 单段失败不影响其它段；只有**全部**分段都失败才判 `status=3`。
- 终止优先于成功：即使已有分段成功，只要收到终止信号，最终状态仍为 `4`，`message`
  为 `任务已终止`，`result` 为 `null`。

---

## 7. 终止任务

`POST /task/terminate/{task_id}/{video_id}`

只对**排队中（`0`）**或**进行中（`1`）**的任务有效，成功后任务状态变为 `4`。

成功响应：

```json
{
  "error": false,
  "message": "",
  "data": { "message": "任务已终止" }
}
```

失败响应（示例）：

```json
{ "error": true, "message": "任务不存在", "data": null }
{ "error": true, "message": "任务已处于终止状态", "data": null }
{ "error": true, "message": "任务已结束，无法终止", "data": null }
```

行为说明：

- **排队中**的任务：立即标记为已终止，工作线程取出该任务时会跳过执行。
- **进行中**的任务：立即标记为已终止并置位终止信号，分析器会在耗时循环中尽快停止——
  YOLO 逐帧检查、MiniCPM 逐段检查且模型流式输出可随时中断、时间水印的 ffmpeg 进程
  会被杀掉。
- 终止后不产生结果，`result` 恒为 `null`，并清除 `progress` 字段。
- 分析器即使忽略信号把任务跑完，最终状态仍以 `4`（已终止）为准，结果会被丢弃。
- 任务已完成/失败/已终止时调用，返回 `error=true`，且不修改原状态。

---

## 8. 删除任务

`POST /task/delete/{task_id}/{video_id}`

成功响应：

```json
{ "error": false, "message": "", "data": { "message": "任务已终止并删除" } }
{ "error": false, "message": "", "data": { "message": "任务已删除" } }
```

- 任务处于**排队中/进行中**：先终止再删除，`data.message` 为 `任务已终止并删除`。
- 任务处于**已完成/失败/已终止**：直接删除，`data.message` 为 `任务已删除`。
- 删除后该任务的内存记录与 `data/tasks/{task_id}__{video_id}.json` 一并移除；此后
  `/task/status`、`/task/status/{task_id}/{video_id}`、`/task/detail/{task_id}/{video_id}`、
  `POST /task/terminate/{task_id}/{video_id}`、`POST /task/delete/{task_id}/{video_id}`
  对该任务一律返回 `任务不存在`，且不会再出现在 `/task/status` 列表中。
- 任务不存在：`{ "error": true, "message": "任务不存在", "data": null }`。

---

## 9. 结果数据结构

### 9.1 `yolo`：按 track_id + name 组织的出现区间

```json
{
  "yolo": [
    {
      "track_id": 3,
      "cls": 0,
      "name": "轿门",
      "start": 12.333,
      "end": 18.667,
      "duration": 6.334,
      "max_conf": 0.87,
      "frames": 20,
      "boxes": [
        { "time": 12.333, "conf": 0.81, "xyxy": [412.5, 233.0, 560.75, 402.25] },
        { "time": 12.667, "conf": 0.87, "xyxy": [415.0, 234.5, 562.0, 404.0] }
      ]
    }
  ]
}
```

| 字段 | 说明 |
| --- | --- |
| `track_id` | 跟踪 id（未启用跟踪时为 `-1`） |
| `cls` | 类别索引 |
| `name` | 类别名称 |
| `start` / `end` | 该目标出现区间的起止时间，**相对视频起点的秒数** |
| `duration` | `end - start` |
| `max_conf` | 区间内最大置信度 |
| `frames` | 区间内命中的采样帧数 |
| `boxes` | 该区间内**每一次检测**的框，按时间升序；每项含 `time`（秒）、`conf`、`xyxy`（`[左上x, 左上y, 右下x, 右下y]`，像素、相对原始帧） |

说明：

- `boxes` 里的条目数与 `frames` 一致（每条采样点一个框），可以据此回溯该目标在某时刻的
  具体位置；坐标为原视频帧的像素值，保留 2 位小数，`time` / `conf` 保留 3 / 4 位。
- `min_track_duration` 过滤掉的结果整条不返回，因此其中的框也不会出现；按
  `conf_threshold` / `filter_negative_track_id` 被丢弃的检测同样不会进入 `boxes`。
- 逐帧框会让结果 JSON 变大约一个数量级（长视频 + 多个目标时更明显）；前端若只需要区间
  可以忽略该字段。

同一目标相邻采样点间隔 ≤ `gap_track_tolerance` 秒时会合并为一个区间。

### 9.2 `minicpm`：作业标注列表（键固定为 `GPT`）

```json
{
  "GPT": [
    {
      "开始时间": "2026-01-01 10:00:05",
      "结束时间": "2026-01-01 10:00:32",
      "分析": "该时间段内，画面检测区域显示有曳引机，所以作业区域为直梯机房。",
      "区域": "直梯机房",
      "行为": "操作员正在检查直梯的驱动主机"
    }
  ]
}
```

- 时间格式为 `YYYY-MM-DD HH:MM:SS`，**绝对时间**（由画面时间戳读出）。
- 分段结果会按段的时间窗口钳制后融合，并按 `开始时间` 升序排序。

---

## 10. `options` 参数

请求里的 `options` 可覆盖下面的参数；**没传就取 `config/config.json` 里的默认值**，所以要改默认行为改配置即可。

| 参数 | 适用 | 默认值 | 改默认值的位置 | 说明 |
| --- | --- | --- | --- | --- |
| `detect_fps` | `yolo` | `3` | `defaults.detect_fps` | 每秒检测多少帧（不是逐帧检测），越大越细但也越慢 |
| `conf_threshold` | `yolo` | `0.25` | `defaults.conf_threshold` | 置信度阈值，**只在跟踪之后过滤输出**，不影响跟踪关联，所以可以放心调高 |
| `gap_track_tolerance` | `yolo` | `1.0` | `defaults.gap_track_tolerance` | 同一目标两次出现间隔超过该秒数就断开成两条结果，详见 [§10.1](#101-gap_track_tolerance-怎么理解) |
| `min_track_duration` | `yolo` | `0` | `defaults.min_track_duration` | 丢弃时长短于该秒数的检测结果（`0` = 不过滤），详见 [§10.2](#102-min_track_duration-怎么理解) |
| `filter_negative_track_id` | `yolo` | `false` | `yolo.filter_negative_track_id` | `true` 时丢弃没有跟踪 id（`track_id < 0`）的检测 |
| `segment_duration` | `minicpm` | `60` | `defaults.segment_duration` | 视频分段时长（秒） |
| `drop_second` | `minicpm` | `1` | `defaults.drop_second` | 长度小于该值的分段会被丢弃 |
| `llm_model` | `minicpm` | `defaults.llm_model`（留空则用 `LLM.models` 首个） | `defaults.llm_model` | 指定 LLM 模型名（见 `config/config.json` 的 `LLM.models`） |
| `yolo_model` | `yolo` | `defaults.yolo_model`（留空则用 `yolo.models` 首个） | `defaults.yolo_model` | 指定 YOLO 模型名（见 `config/config.json` 的 `yolo.models`） |

### 10.1 `gap_track_tolerance` 怎么理解

同一个目标（`track_id` + 类别名相同）在视频里每次被检测到都会记一个时间点，聚合时从前往
后扫，只看**相邻两次出现的时间差**：

| 相邻两次出现的时间差 | 处理 |
| --- | --- |
| ≤ `gap_track_tolerance` 秒 | 认为目标一直在，属于**同一段**，区间继续往后延伸 |
| > `gap_track_tolerance` 秒 | 认为中间目标消失了，**从这里另起一段**新结果 |

举例：`detect_fps=3` 时约每 0.33s 采一帧，取 `gap_track_tolerance=1.0`：

| 某目标出现的时间点（秒） | 聚合结果 |
| --- | --- |
| 0.0 / 0.33 / 0.67 / 1.0 | 每步间隔都 ≤ 1.0 → 合成一条 `0.0 ~ 1.0` |
| 0.0 / 0.33 / 2.0 | `2.0 - 0.33 = 1.67 > 1.0` → 断开，得到 `0.0 ~ 0.33` 和 `2.0 ~ 2.0` 两条 |

调大：中间短暂丢失也算同一段（结果更少、更长）；调小：稍微断一下就算两段（结果更多、更碎）。

### 10.2 `min_track_duration` 怎么理解

每条结果的 `duration = 结束时间 - 开始时间`，只出现一帧的检测 `duration = 0`。
`min_track_duration` 表示「短于多少秒的结果直接丢掉」，用来滤掉一闪而过的误检：

| `min_track_duration` | 效果 |
| --- | --- |
| `0`（默认） | 不过滤，保留全部结果 |
| `0.5` | 丢掉 `duration < 0.5s` 的结果 |

取值建议：至少要大于抽帧间隔 `1 / detect_fps`，否则单帧结果也可能留下来。
例如 `detect_fps=10` 时相邻两帧相隔 0.1s，`min_track_duration=0.5` 相当于要求目标连续出现
6 帧（0.5s）以上才算数。

`yolo` 的输出过滤顺序是：先按 `conf_threshold` 去掉低置信度检测 → 再按
`filter_negative_track_id` 去掉无跟踪 id 的检测 → 最后按 `min_track_duration` 丢掉过短的区间。

---

## 11. `video.uid` 解析规则

后端按以下优先级把 `video.uid` / `video.path` 解析为真实视频文件（配置项
`video_root` 为视频根目录）：

1. 请求中的 `path` 且文件存在（绝对路径，或相对项目根 / 视频根）。
2. `config/config.json` 的 `uid_map` 中配置的 `uid → 路径`。
3. 视频根目录下的 `uid`（自动补全 `.mp4/.MP4/.mov/.avi/.mkv/.ts/...` 扩展名）。
4. 在视频根目录下按文件名（不含扩展名）模糊匹配。

全部失败则返回 `未找到视频文件`。
