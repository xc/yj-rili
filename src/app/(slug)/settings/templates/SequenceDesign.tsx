"use client";

import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type Modifier,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDownOutlined, DeleteOutlined, HolderOutlined } from "@ant-design/icons";
import { Button, Form, Input, Modal, message } from "antd";
import { useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from "react";

const NEW_STEP_ID = "sequence-new-step";
const STEP_LIST_ID = "sequence-step-list";

const collisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args);
  const collisions = pointerCollisions.length > 0 ? pointerCollisions : closestCenter(args);
  const stepHit = collisions.find(
    (collision) => collision.id !== STEP_LIST_ID && collision.id !== NEW_STEP_ID,
  );
  return stepHit ? [stepHit] : collisions;
};

const restrictSortableToVertical: Modifier = ({ transform, active }) => {
  if (active?.id === NEW_STEP_ID) {
    return transform;
  }
  return { ...transform, x: 0 };
};

export type SequenceStep = {
  key: string;
  area: string;
  objectName: string;
  extra: Record<string, unknown>;
};

function indexForInsert(event: DragOverEvent | DragEndEvent, steps: SequenceStep[]) {
  if (!event.over || event.over.id === STEP_LIST_ID) {
    return steps.length;
  }
  const overIndex = steps.findIndex((step) => step.key === event.over?.id);
  if (overIndex < 0) {
    return steps.length;
  }
  const translated = event.active.rect.current.translated;
  const activeCenter = translated ? translated.top + translated.height / 2 : event.over.rect.top;
  const midpoint = event.over.rect.top + event.over.rect.height / 2;
  return activeCenter > midpoint ? overIndex + 1 : overIndex;
}

function InsertPreview({ showArrow }: { showArrow: boolean }) {
  return (
    <div className="w-1/2">
      <div className="rounded border border-dashed border-[#1677ff] bg-[#e6f4ff] px-3 py-2 text-[#1677ff]">
        区域: 对象
      </div>
      {showArrow ? (
        <div className="flex justify-center py-1 text-neutral-400">
          <ArrowDownOutlined />
        </div>
      ) : null}
    </div>
  );
}

const sourceStep: SequenceStep = { key: NEW_STEP_ID, area: "区域", objectName: "对象", extra: {} };

export type SequenceEditor = {
  id: string;
  ruleName: string;
  steps: SequenceStep[];
  isNew?: boolean;
};

function ruleContentOf(rule: unknown) {
  if (!rule || typeof rule !== "object" || !("ruleContent" in rule)) {
    return [];
  }
  return Array.isArray(rule.ruleContent) ? rule.ruleContent : [];
}

function itemId(item: object, index: number) {
  return "id" in item && typeof item.id === "string" ? item.id : String(index);
}

function ruleObject(rule: unknown) {
  return rule && typeof rule === "object" && !Array.isArray(rule) ? rule : {};
}

function StepCard({
  step,
  selected,
  overlay,
  drag,
}: {
  step: SequenceStep;
  selected?: boolean;
  overlay?: boolean;
  drag?: HTMLAttributes<HTMLDivElement>;
}) {
  const label = `${step.area || "—"}: ${step.objectName || "—"}`;
  return (
    <div
      title={overlay ? undefined : label}
      className={`flex select-none items-center gap-2 rounded border px-3 py-2 ${
        overlay
          ? "cursor-grabbing border-[#1677ff] bg-white shadow-lg"
          : selected
            ? "cursor-pointer border-[#1677ff] bg-[#e6f4ff] hover:border-[#0958d9]"
            : "cursor-pointer border-neutral-200 bg-white hover:border-[#1677ff]"
      }`}
      {...drag}
    >
      <span
        aria-hidden
        className={`inline-flex text-neutral-400 ${overlay ? "cursor-grabbing" : "cursor-pointer"}`}
      >
        <HolderOutlined />
      </span>
      <span className="min-w-0 flex-1 truncate">
        {label}
      </span>
    </div>
  );
}

function SortableStep({
  step,
  selected,
  showArrow,
  onSelect,
}: {
  step: SequenceStep;
  selected: boolean;
  showArrow: boolean;
  onSelect: (key: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: step.key,
  });

  return (
    <div
      ref={setNodeRef}
      className="w-1/2"
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <div onClick={() => onSelect(step.key)} className={isDragging ? "opacity-40" : undefined}>
        <StepCard step={step} selected={selected} drag={{ ...attributes, ...listeners }} />
      </div>
      {showArrow ? (
        <div className="flex justify-center py-1 text-neutral-400">
          <ArrowDownOutlined />
        </div>
      ) : null}
    </div>
  );
}

function NewStepSource() {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: NEW_STEP_ID });
  return (
    <div ref={setNodeRef} className={isDragging ? "opacity-40" : undefined}>
      <StepCard step={sourceStep} drag={{ ...attributes, ...listeners }} />
    </div>
  );
}

function StepList({ children, empty }: { children: ReactNode; empty: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: STEP_LIST_ID });
  return (
    <div
      ref={setNodeRef}
      className={`flex max-h-[60vh] min-h-24 flex-col items-center overflow-auto rounded bg-white ${
        empty
          ? `border border-dashed px-3 py-8 text-center text-neutral-400 ${
              isOver ? "border-[#1677ff]" : "border-neutral-200"
            }`
          : "p-3"
      }`}
    >
      {empty ? "暂无条件" : children}
    </div>
  );
}

export function readSequenceEditor(rule: unknown, ruleId: string): SequenceEditor | null {
  const item = ruleContentOf(rule).find(
    (entry, index) => entry && typeof entry === "object" && itemId(entry, index) === ruleId,
  );
  if (!item || typeof item !== "object" || !("type" in item) || item.type !== "sequence") {
    return null;
  }
  const condition: unknown[] =
    "condition" in item && Array.isArray(item.condition) ? item.condition : [];
  const ruleName = "ruleName" in item && typeof item.ruleName === "string" ? item.ruleName : "";
  const steps = condition.map((step, index) => {
    const record =
      step && typeof step === "object" && !Array.isArray(step)
        ? (step as Record<string, unknown>)
        : {};
    const extra = { ...record };
    delete extra.area;
    delete extra.objectName;
    return {
      key: `${ruleId}-${index}`,
      area: typeof record.area === "string" ? record.area : "",
      objectName: typeof record.objectName === "string" ? record.objectName : "",
      extra,
    };
  });
  return { id: ruleId, ruleName, steps };
}

export function SequenceDesign({
  rule,
  editor,
  onEditorChange,
  onClose,
  onCommit,
}: {
  rule: unknown;
  editor: SequenceEditor | null;
  onEditorChange: (editor: SequenceEditor) => void;
  onClose: () => void;
  onCommit: (rule: object, action: "save" | "delete") => boolean | void | Promise<boolean | void>;
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overlayWidth, setOverlayWidth] = useState<number>();
  const [insertIndex, setInsertIndex] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const skipDropAnimation = useRef(false);

  useEffect(() => {
    skipDropAnimation.current = false;
  });

  const selected = editor?.steps.find((step) => step.key === selectedKey) ?? null;
  const dragging =
    dragKey === NEW_STEP_ID
      ? sourceStep
      : (editor?.steps.find((step) => step.key === dragKey) ?? null);

  const updateSelected = (patch: Partial<Pick<SequenceStep, "area" | "objectName">>) => {
    if (!editor || !selected) {
      return;
    }
    onEditorChange({
      ...editor,
      steps: editor.steps.map((step) => (step.key === selected.key ? { ...step, ...patch } : step)),
    });
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  const clearDrag = () => {
    setDragKey(null);
    setOverlayWidth(undefined);
    setInsertIndex(null);
  };

  const onDragOver = (event: DragOverEvent) => {
    if (!editor || event.active.id !== NEW_STEP_ID) {
      setInsertIndex(null);
      return;
    }
    setInsertIndex(event.over ? indexForInsert(event, editor.steps) : null);
  };

  const onDragEnd = (event: DragEndEvent) => {
    const index = editor && event.over && event.active.id === NEW_STEP_ID
      ? indexForInsert(event, editor.steps)
      : null;
    if (event.active.id === NEW_STEP_ID && event.over) {
      skipDropAnimation.current = true;
    }
    clearDrag();
    if (!editor || !event.over) {
      return;
    }
    if (event.active.id === NEW_STEP_ID && index !== null) {
      const steps = [...editor.steps];
      const step: SequenceStep = {
        key: `new-${Date.now()}`,
        area: sourceStep.area,
        objectName: sourceStep.objectName,
        extra: {},
      };
      steps.splice(index, 0, step);
      onEditorChange({ ...editor, steps });
      setSelectedKey(step.key);
      return;
    }
    if (event.active.id === event.over.id) {
      return;
    }
    const from = editor.steps.findIndex((step) => step.key === event.active.id);
    const to = editor.steps.findIndex((step) => step.key === event.over?.id);
    if (from < 0 || to < 0) {
      return;
    }
    onEditorChange({ ...editor, steps: arrayMove(editor.steps, from, to) });
  };

  const onSave = async () => {
    if (!editor) {
      return;
    }
    const ruleName = editor.ruleName.trim();
    if (!ruleName) {
      message.error("请填写名称");
      return;
    }
    if (editor.steps.some((step) => !step.area.trim() || !step.objectName.trim())) {
      message.error("请填写区域和对象");
      return;
    }

    const condition = editor.steps.map((step) => ({
      area: step.area.trim(),
      objectName: step.objectName.trim(),
      ...step.extra,
    }));
    const current = ruleObject(rule);
    const content = ruleContentOf(current);
    const ruleContent = editor.isNew
      ? [...content, { id: editor.id, type: "sequence", ruleName, condition }]
      : content.map((item, index) => {
          if (!item || typeof item !== "object" || itemId(item, index) !== editor.id) {
            return item;
          }
          return { ...item, ruleName, condition };
        });

    setSaving(true);
    try {
      const saved = await onCommit({ ...current, ruleContent }, "save");
      if (saved !== false) {
        setSelectedKey(null);
        onClose();
      }
    } catch (error) {
      message.error(error instanceof Error ? error.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const onDeleteStep = (key: string) => {
    if (!editor) {
      return;
    }
    Modal.confirm({
      title: "确认删除",
      content: "确定删除该条件吗？",
      okText: "删除",
      okType: "danger",
      cancelText: "取消",
      zIndex: 2000,
      onOk: () => {
        const index = editor.steps.findIndex((step) => step.key === key);
        const steps = editor.steps.filter((step) => step.key !== key);
        onEditorChange({ ...editor, steps });
        setSelectedKey((current) =>
          current === key ? (steps[index]?.key ?? steps[index - 1]?.key ?? null) : current,
        );
      },
    });
  };

  return (
    <>
      <Modal
        title={editor ? (editor.isNew ? "添加：序列" : `编辑：${editor.ruleName}`) : "编辑规则"}
        open={editor !== null}
        onOk={onSave}
        onCancel={() => {
          if (!saving) {
            setSelectedKey(null);
            onClose();
          }
        }}
        confirmLoading={saving}
        okText="保存"
        cancelText="取消"
        width={1080}
        zIndex={1200}
        destroyOnHidden
      >
        {editor ? (
          <>
            <Form layout="horizontal" requiredMark>
              <Form.Item label="名称" required>
                <Input
                  value={editor.ruleName}
                  placeholder="请输入名称"
                  onChange={(event) => onEditorChange({ ...editor, ruleName: event.target.value })}
                />
              </Form.Item>
            </Form>
          </>
        ) : null}
        <DndContext
          sensors={sensors}
          collisionDetection={collisionDetection}
          modifiers={[restrictSortableToVertical]}
          onDragStart={(event) => {
            setDragKey(String(event.active.id));
            setOverlayWidth(event.active.rect.current.initial?.width);
            setInsertIndex(event.active.id === NEW_STEP_ID ? (editor?.steps.length ?? 0) : null);
          }}
          onDragOver={onDragOver}
          onDragEnd={onDragEnd}
          onDragCancel={clearDrag}
        >
          <div className="flex gap-4">
            <div className="w-48 shrink-0">
              <NewStepSource />
              <div className="mt-2 text-neutral-400">拖到到序列表可添加</div>
            </div>
            <div className="min-w-0 flex-1">
              <SortableContext
                items={editor?.steps.map((step) => step.key) ?? []}
                strategy={verticalListSortingStrategy}
              >
                <StepList empty={!editor?.steps.length && insertIndex === null}>
                  {editor?.steps.flatMap((step, index) => {
                    const nodes = [];
                    if (insertIndex === index) {
                      nodes.push(
                        <InsertPreview key="insert-preview" showArrow={index < editor.steps.length} />,
                      );
                    }
                    nodes.push(
                      <SortableStep
                        key={step.key}
                        step={step}
                        selected={step.key === selectedKey}
                        showArrow={
                          index < editor.steps.length - 1 || insertIndex === editor.steps.length
                        }
                        onSelect={setSelectedKey}
                      />,
                    );
                    return nodes;
                  })}
                  {insertIndex !== null && insertIndex === (editor?.steps.length ?? 0) ? (
                    <InsertPreview showArrow={false} />
                  ) : null}
                </StepList>
              </SortableContext>
            </div>
            <div className="w-72 shrink-0 rounded border border-neutral-200 bg-white p-4">
              {selected ? (
                <Form layout="vertical">
                  <Form.Item label="区域">
                    <Input
                      value={selected.area}
                      placeholder="请输入区域"
                      onChange={(event) => updateSelected({ area: event.target.value })}
                    />
                  </Form.Item>
                  <Form.Item label="对象">
                    <Input
                      value={selected.objectName}
                      placeholder="请输入对象"
                      onChange={(event) => updateSelected({ objectName: event.target.value })}
                    />
                  </Form.Item>
                  <Button
                    danger
                    icon={<DeleteOutlined />}
                    onClick={() => onDeleteStep(selected.key)}
                  >
                    删除
                  </Button>
                </Form>
              ) : (
                <div className="text-neutral-400">请选择条件</div>
              )}
            </div>
          </div>
          <DragOverlay
            zIndex={1400}
            dropAnimation={skipDropAnimation.current ? null : undefined}
          >
            {dragging ? (
              <div style={{ width: overlayWidth }}>
                <StepCard step={dragging} overlay />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      </Modal>
    </>
  );
}
