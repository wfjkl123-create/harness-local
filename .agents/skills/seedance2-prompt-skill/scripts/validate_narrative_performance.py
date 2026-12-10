#!/usr/bin/env python3
"""Mechanical guardrails plus explicitly non-authoritative performance hints.

PASS is not a semantic review or a prediction of generated video quality.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
from dataclasses import asdict, dataclass
from pathlib import Path


VALIDATOR_VERSION = "narrative-performance-2.3"
# Find explicit numeric ranges wherever they occur, including shot labels,
# bullets and inline headings. Only spoken quotation spans are excluded.
TIME_RANGE_RE = re.compile(r"(?<![A-Za-z0-9.])(?P<start>-?\d+(?:\.\d+)?)\s*(?:s|秒)?\s*[-—–~～至到]\s*(?P<end>-?\d+(?:\.\d+)?)\s*(?:s\b|秒)", re.I | re.M)
SHOT_LABEL_RE = re.compile(r"镜头|分镜|shot|cut", re.I)
QUOTE_RE = re.compile(r"[“\"]([^”\"\n]+)[”\"]")
SPOKEN_PREFIX_RE = re.compile(r"(?:说|问|回答|反问|开口|继续|念|喊|对白|台词)(?:道)?\s*[:：]\s*$")
BARE_SPOKEN_PREFIX_RE = re.compile(r"(?:说|问|回答|反问|念|喊)(?:道)?\s*$")
REFERENCE_PREFIX_RE = re.compile(r"(?:听见|听到|说到|说出|重音|重读|强调|字词|词语|词组|短语)\s*[:：]?\s*$")
REFERENCE_SUFFIX_RE = re.compile(r"\s*(?:说得|读得|之前|之后|时|后|才|两字|几个字|这几个字)")
ABSTRACT = ("紧张", "尴尬", "被戳中", "自然", "克制", "松弛", "犹豫", "开心", "震惊", "难过", "不安")
TRIGGER = ("听见", "看到", "看见", "当", "说到", "话音", "触到", "因为", "这句话", "问完", "产品出现", "举起")
ATTENTION = ("视线", "眼睛", "看向", "目光", "头晚", "转头", "没有看", "不看镜头")
BODY = ("呼吸", "鼻息", "吞咽", "手指", "拇指", "下颌", "肩", "嘴角", "嘴唇", "气口", "停住", "停半拍", "松开", "收住", "压住", "身体", "上身", "眉")
CHOICE = ("才", "没有立刻", "仍", "继续", "忍住", "收住", "选择", "回答", "反问", "开口", "不接话", "靠近", "移开")
FEEDBACK = ("听者", "对方", "她听见", "回应", "反馈", "衣料", "布料", "包带", "背景", "路人", "车流", "镜头", "肩带")
END_STATE = ("末态", "收尾", "停在", "保持", "留下", "余波", "仍看", "最后", "结束", "稳住", "没有定格")
SPEECH = ("说", "问", "回答", "开口", "反问", "低声", "音量", "声线", "气口", "原音频")
LISTENER = ("听者", "对方", "另一人", "试穿者", "推荐者", "朋友", "她听见", "同时")
NEGATIVE_MARKERS = ("不要", "禁止", "不得", "无字幕", "无文字", "无水印", "不看镜头", "不能", "避免")
TRIGGER_CLOCK_RE = re.compile(r"(?:之前|直到|听(?:见|到).{0,18}(?:时|后|才)|说(?:到|出).{0,18}(?:时|后|才)|话音.{0,12}(?:时|后|才)|(?:放下|推到|接触|响起).{0,12}(?:时|后|才))")
FACS_AU_RE = re.compile(r"(?<![A-Za-z0-9_])(?:FACS|AU(?:\s*0?\d{1,2}(?:[A-E])?)?|Action\s+Units?)(?![A-Za-z0-9_])", re.I)
MODEL_FACING_GOVERNANCE_BLOCK_RE = re.compile(
    r"【(?P<block_type>performance-continuity-v1|director-constraints-v1)｜"
    r"(?P<shot_id>[^｜\n】]+)(?:｜[^\n】]+)*】[\s\S]*?"
    r"【/(?P=block_type)｜(?P=shot_id)】"
)
GOVERNANCE_LABEL_RE = re.compile(r"【/?(?:performance-continuity-v1|director-constraints-v1)｜[^\n】]+】")


@dataclass
class Finding:
    code: str
    severity: str
    message: str


def contains_any(text: str, terms: tuple[str, ...]) -> bool:
    return any(term in text for term in terms)


def parse_ranges(text: str) -> list[tuple[float, float]]:
    return [(float(m.group("start")), float(m.group("end"))) for m in TIME_RANGE_RE.finditer(text)]


def spoken_quotes(text: str) -> list[re.Match[str]]:
    """Conservative lexical attribution, not a semantic dialogue parser.

    Immediate speaking syntax wins; trigger-word and emphasis references do
    not become extra turns merely because a previous sentence contained 说.
    """
    result = []
    for match in QUOTE_RE.finditer(text):
        before = text[max(0, match.start() - 80):match.start()]
        after = text[match.end():match.end() + 16]
        explicit = SPOKEN_PREFIX_RE.search(before)
        reference = REFERENCE_PREFIX_RE.search(before) or REFERENCE_SUFFIX_RE.match(after)
        if explicit or (not reference and (BARE_SPOKEN_PREFIX_RE.search(before) or match.group(1).rstrip().endswith(("。", "！", "？", ".", "!", "?")))):
            result.append(match)
    return result


def mask_spoken_quotes(text: str, quotes: list[re.Match[str]]) -> str:
    # Preserve offsets for timeline attribution; do not remove other quoted
    # director instructions such as 使用“AU4”.
    chars = list(text)
    for quote in quotes:
        chars[quote.start():quote.end()] = " " * (quote.end() - quote.start())
    return "".join(chars)


def without_governance_blocks(text: str) -> str:
    """Remove compiler-required control blocks from semantic prose counting.

    The blocks remain model-facing continuity constraints, but their labels,
    quoted emphasis anchors, and repeated prohibitions are not additional
    dialogue turns or free-form negative prompting.
    """
    return MODEL_FACING_GOVERNANCE_BLOCK_RE.sub("", text)


def validate(text: str, profile: str, duration: float | None, control: str = "timeline") -> dict[str, object]:
    findings: list[Finding] = []
    if profile not in ("dialogue", "character-action"):
        findings.append(Finding("INVALID_PROFILE", "error", "Unsupported profile."))
    if control not in ("sequence", "timeline"):
        findings.append(Finding("INVALID_CONTROL", "error", "control must be sequence or timeline."))
    if duration is not None and (not math.isfinite(duration) or duration <= 0):
        findings.append(Finding("INVALID_DURATION", "error", "duration must be a finite positive number."))
    semantic_text = without_governance_blocks(text)
    if GOVERNANCE_LABEL_RE.search(semantic_text):
        findings.append(Finding(
            "MALFORMED_GOVERNANCE_BLOCK",
            "error",
            "director/performance governance blocks must close with the same block type and Shot ID.",
        ))
    # Quote offsets and timeline offsets must use the same stripped text;
    # compiler control blocks before the timeline must not shift attribution.
    quotes = spoken_quotes(semantic_text)
    direction_text = mask_spoken_quotes(semantic_text, quotes)
    range_matches = list(TIME_RANGE_RE.finditer(direction_text))
    ranges = [(float(match.group("start")), float(match.group("end"))) for match in range_matches]

    if profile == "dialogue" and not quotes:
        findings.append(Finding("MISSING_DIALOGUE", "error", "dialogue profile requires at least one spoken line in quotation marks."))
    if control == "timeline" and not ranges:
        findings.append(Finding("MISSING_PERFORMANCE_TIMELINE", "error", "timeline 模式需要显式时段；日常自然先后可选择 sequence，无需凑三个时段。"))
    if profile == "dialogue" and quotes and not TRIGGER_CLOCK_RE.search(text):
        findings.append(Finding("MISSING_DIALOGUE_TRIGGER_CLOCK", "warning", "词法未识别对白触发先后；人工检查重要回应是否有原因，不要求每句附加新动作或禁止提前反应。"))
    if FACS_AU_RE.search(mask_spoken_quotes(text, spoken_quotes(text))):
        findings.append(Finding("FACS_AU_IN_MODEL_PROMPT", "error", "FACS/AU 只能留在导演审计记录；模型提示词必须改写为可见的自然语言面部变化。"))

    if ranges:
        if abs(ranges[0][0]) > 0.001:
            findings.append(Finding("TIMELINE_START_NOT_ZERO", "error", "显式时间轴必须从 0 秒开始。"))
        for start, end in ranges:
            if not math.isfinite(start) or not math.isfinite(end):
                findings.append(Finding("NONFINITE_TIME_RANGE", "error", "时间轴数值超出有限范围，必须改为有限秒数。"))
                continue
            if start < 0 or end <= start:
                findings.append(Finding("INVALID_TIME_RANGE", "error", f"时间段 {start:g}-{end:g}s 必须满足 end > start。"))
        # Shot ranges must be contiguous. A long shot may contain timed sub-beats
        # (ref 49 §2.1): a range fully inside the current shot range is a beat of
        # that shot; beats must stay in order inside it, and small pauses between
        # beats are allowed because the enclosing shot already covers the time.
        # A range labelled as a shot on its own line (镜头/Shot/CUT) is always a
        # shot and must follow the previous shot; only unlabelled ranges inside
        # the current shot count as beats.
        eps = 0.001
        parent = None
        last_beat = None
        for match, current in zip(range_matches, ranges):
            line_start = direction_text.rfind("\n", 0, match.start()) + 1
            shot_labelled = bool(SHOT_LABEL_RE.search(direction_text[line_start:match.start()]))
            if parent is not None and not shot_labelled and current != parent and current[0] >= parent[0] - eps and current[1] <= parent[1] + eps:
                if last_beat is not None and current[0] < last_beat[1] - eps:
                    findings.append(Finding("TIMELINE_OUT_OF_ORDER", "error", f"时间段 {current[0]:g}-{current[1]:g}s 在正文中乱序或与上一段重叠。"))
                    break
                last_beat = current
                continue
            if parent is not None:
                if current[0] < parent[0] or current[0] < parent[1] - eps:
                    findings.append(Finding("TIMELINE_OUT_OF_ORDER", "error", f"时间段 {current[0]:g}-{current[1]:g}s 在正文中乱序或与上一段重叠。"))
                    break
                if current[0] - parent[1] > eps:
                    findings.append(Finding("TIMELINE_GAP", "error", f"时间轴在 {parent[1]:g}s 到 {current[0]:g}s 之间存在大空洞。"))
                    break
            parent = current
            last_beat = None
        if duration is not None and abs(max(end for _, end in ranges) - duration) > 0.001:
            findings.append(Finding("DURATION_NOT_COVERED", "error", f"时间轴末端未覆盖声明总时长 {duration:g}s。"))
        if profile == "dialogue" and any(quote.start() < range_matches[0].start() for quote in quotes):
            findings.append(Finding("DIALOGUE_OUTSIDE_TIMELINE", "error", "对白出现在首个表演时码之前，未绑定到可执行时间段。"))

    # These vocabulary groups are hints, not a requirement to spell out eyes,
    # breathing, a fresh listener gesture, or a full chain for every line.
    chain_groups = {
        "MISSING_TRIGGER": TRIGGER,
        "MISSING_ACTIVE_CHOICE": CHOICE + ("为了", "想让", "希望", "不想", "想", "收好", "整理", "离开", "拥抱"),
        "MISSING_END_STATE": END_STATE + ("继续", "离开", "收好", "放回", "走回", "拥抱", "笑起来"),
    }
    for code, terms in chain_groups.items():
        if not contains_any(direction_text, terms):
            findings.append(Finding(code, "warning", f"词法未识别 {code}；人工核对情境、人物目的与行为结果，禁止为消除此提示硬加微动作。"))

    for term in ABSTRACT:
        for match in re.finditer(re.escape(term), direction_text):
            window = direction_text[max(0, match.start() - 90): min(len(direction_text), match.end() + 120)]
            if not contains_any(window, TRIGGER + CHOICE + ("为了", "不想", "想让", "整理", "收好", "庆祝", "拥抱")):
                findings.append(Finding("ABSTRACT_EMOTION_WITHOUT_CARRIER", "warning", f"情绪“{term}”的情境、目的或承载行为不明确，需人工复核；不要求补眼眉呼吸词。"))
                break

    for quote in quotes:
        before = semantic_text[max(0, quote.start() - 180):quote.start()]
        if not contains_any(before, SPEECH):
            findings.append(Finding("DIALOGUE_WITHOUT_SPEAKER_ACTION", "warning", f"台词“{quote.group(1)}”说话人归属需人工确认；不要求新增开口动作。"))

    # “点头像” is purchase-guidance dialogue, not the generic nod action
    # “点头”.  Exclude the lexical continuation so exact ad copy is not
    # forced to change merely to satisfy the performance lint.
    nod_re = r"(?:轻轻|微微)?点头(?!像)"
    if re.search(nod_re, direction_text):
        for match in re.finditer(nod_re, direction_text):
            prefix = direction_text[max(0, match.start() - 6):match.start()]
            if "不" in prefix or "没有" in prefix:
                continue
            window = direction_text[max(0, match.start() - 100):min(len(direction_text), match.end() + 100)]
            if not contains_any(window, TRIGGER):
                findings.append(Finding("GENERIC_REACTION_ACTION", "warning", "点头的情境原因未被词法识别；人工检查是否模板化，不必追加身体余波。"))
                break

    # Exclude verbatim dialogue from stylistic advice: never rewrite source lines
    # merely because the character says '不要' or describes their own gestures.
    negative_count = sum(direction_text.count(term) for term in NEGATIVE_MARKERS)
    if negative_count > 8:
        findings.append(Finding("NEGATIVE_OVERLOAD", "warning", f"方向正文含 {negative_count} 个否定标记；反向表演指人物有目的地管理外在状态，不是堆否定词。人工区分必要物理/保真约束，不自动删除。"))
    expression_parts = ("眉", "眼睛", "眼神", "目光", "嘴角", "嘴唇", "下颌", "鼻息", "呼吸", "吞咽")
    for sentence in re.split(r"[。\n]", direction_text):
        part_count = sum(term in sentence for term in expression_parts)
        if part_count >= 5:
            findings.append(Finding("PERFORMANCE_OVERCONTROL", "warning", "同一语句密集指定至少五类面部/呼吸部位；人工检查是否无原因的并发微动作。产品接触和原片必须保留的动作不因此删除。"))
            break

    unique: dict[tuple[str, str], Finding] = {}
    for finding in findings:
        unique[(finding.code, finding.message)] = finding
    final_findings = list(unique.values())
    return {
        "status": "PASS" if not any(item.severity == "error" for item in final_findings) else "FAIL",
        "validatorVersion": VALIDATOR_VERSION,
        "control": control,
        "validationScope": "mechanical-only; PASS does not prove semantic adequacy or video quality",
        "requiresSemanticReview": True,
        "profile": profile,
        "duration": duration if duration is None or math.isfinite(duration) else None,
        "timeRanges": [{"start": start if math.isfinite(start) else None, "end": end if math.isfinite(end) else None} for start, end in ranges],
        "dialogueCount": len(quotes),
        "dialogueCountScope": "lexically attributed spoken quotations; manual attribution review required",
        "findings": [asdict(item) for item in final_findings],
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("prompt", type=Path)
    parser.add_argument("--profile", choices=("dialogue", "character-action"), default="dialogue")
    parser.add_argument("--duration", type=float)
    parser.add_argument("--control", choices=("sequence", "timeline"), default="timeline")
    parser.add_argument("--report", type=Path)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()

    raw = args.prompt.read_bytes()
    text = raw.decode("utf-8")
    report = validate(text, args.profile, args.duration, args.control)
    report["promptPath"] = str(args.prompt.resolve())
    report["promptSha256"] = hashlib.sha256(raw).hexdigest()
    encoded = json.dumps(report, ensure_ascii=False, indent=2, allow_nan=False)
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(encoded + "\n", encoding="utf-8")
    if args.json or not args.report:
        print(encoded)
    else:
        print(f"{report['status']}: {args.prompt} -> {args.report}")
    return 0 if report["status"] == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
