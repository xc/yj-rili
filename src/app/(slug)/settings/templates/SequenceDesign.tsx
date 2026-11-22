"use client";

import { DeleteOutlined, EditOutlined, HolderOutlined, PlusOutlined } from "@ant-design/icons";
import { Button, Form, Input, Modal, Space, Table, message } from "antd";
import { useState } from "react";

export type SequenceStep = {
  key: string;
  area: string;
  objectName: string;
  extra: Record<string, unknown>;
};

export type SequenceEditor = {
  id: string;
  ruleName: string;
  steps: SequenceStep[];
  isNew?: boolean;
};

type StepDraft = {
  key: string;
  area: string;
  objectName: string;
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
  const [stepDraft, setStepDraft] = useState<StepDraft | null>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const openNewStep = () => {
    setStepDraft({ key: `new-${Date.now()}`, area: "", objectName: "" });
  };

  const moveStep = (fromKey: string, toKey: string) => {
    if (!editor || !fromKey || fromKey === toKey) {
      return;
    }
    const from = editor.steps.findIndex((step) => step.key === fromKey);
    const to = editor.steps.findIndex((step) => step.key === toKey);
    if (from < 0 || to < 0) {
      return;
    }
    const steps = [...editor.steps];
    const [moved] = steps.splice(from, 1);
    steps.splice(to, 0, moved);
    onEditorChange({ ...editor, steps });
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
        setStepDraft(null);
        onClose();
      }
    } catch (error) {
      message.error(error instanceof Error ? error.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const onSaveStep = () => {
    if (!editor || !stepDraft) {
      return;
    }
    const area = stepDraft.area.trim();
    const objectName = stepDraft.objectName.trim();
    if (!area) {
      message.error("请填写区域");
      return;
    }
    if (!objectName) {
      message.error("请填写对象");
      return;
    }
    const exists = editor.steps.some((step) => step.key === stepDraft.key);
    onEditorChange({
      ...editor,
      steps: exists
        ? editor.steps.map((step) =>
            step.key === stepDraft.key ? { ...step, area, objectName } : step,
          )
        : [...editor.steps, { key: stepDraft.key, area, objectName, extra: {} }],
    });
    setStepDraft(null);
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
        onEditorChange({
          ...editor,
          steps: editor.steps.filter((step) => step.key !== key),
        });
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
            setStepDraft(null);
            onClose();
          }
        }}
        confirmLoading={saving}
        okText="保存"
        cancelText="取消"
        width={720}
        zIndex={1200}
        destroyOnHidden
      >
        {editor ? (
          <>
            <Form layout="vertical" requiredMark>
              <Form.Item label="名称" required>
                <Input
                  value={editor.ruleName}
                  placeholder="请输入名称"
                  onChange={(event) => onEditorChange({ ...editor, ruleName: event.target.value })}
                />
              </Form.Item>
            </Form>
            <div className="mb-3 flex justify-end">
              <Button
                type="primary"
                icon={<PlusOutlined />}
                aria-label="添加条件"
                onClick={openNewStep}
              />
            </div>
          </>
        ) : null}
        <Table
          className="rili-task-table"
          size="small"
          pagination={false}
          dataSource={editor?.steps ?? []}
          rowKey="key"
          locale={{ emptyText: "暂无条件" }}
          rowClassName={(record) => (record.key === dragKey ? "opacity-50" : "")}
          onRow={(record) => ({
            onDragOver: (event) => {
              event.preventDefault();
            },
            onDrop: (event) => {
              event.preventDefault();
              const fromKey = event.dataTransfer.getData("text/plain") || dragKey || "";
              moveStep(fromKey, record.key);
              setDragKey(null);
            },
          })}
          columns={[
            {
              title: "",
              key: "drag",
              width: 48,
              render: (_: unknown, record: SequenceStep) => (
                <span
                  draggable
                  aria-label="拖动排序"
                  className="inline-flex cursor-grab text-neutral-400 active:cursor-grabbing"
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", record.key);
                    setDragKey(record.key);
                  }}
                  onDragEnd={() => setDragKey(null)}
                >
                  <HolderOutlined />
                </span>
              ),
            },
            { title: "区域", dataIndex: "area", key: "area" },
            { title: "对象", dataIndex: "objectName", key: "objectName" },
            {
              title: "操作",
              key: "actions",
              width: 160,
              render: (_: unknown, record: SequenceStep) => (
                <Space size="small">
                  <Button
                    size="small"
                    icon={<EditOutlined />}
                    onClick={() =>
                      setStepDraft({
                        key: record.key,
                        area: record.area,
                        objectName: record.objectName,
                      })
                    }
                  >
                    编辑
                  </Button>
                  <Button
                    size="small"
                    danger
                    icon={<DeleteOutlined />}
                    onClick={() => onDeleteStep(record.key)}
                  >
                    删除
                  </Button>
                </Space>
              ),
            },
          ]}
        />
      </Modal>
      <Modal
        title="编辑条件"
        open={stepDraft !== null}
        onOk={onSaveStep}
        onCancel={() => setStepDraft(null)}
        okText="确定"
        cancelText="取消"
        zIndex={1400}
        destroyOnHidden
      >
        {stepDraft ? (
          <Form layout="vertical" requiredMark>
            <Form.Item label="区域" required>
              <Input
                value={stepDraft.area}
                placeholder="请输入区域"
                onChange={(event) => setStepDraft({ ...stepDraft, area: event.target.value })}
              />
            </Form.Item>
            <Form.Item label="对象" required>
              <Input
                value={stepDraft.objectName}
                placeholder="请输入对象"
                onChange={(event) =>
                  setStepDraft({ ...stepDraft, objectName: event.target.value })
                }
              />
            </Form.Item>
          </Form>
        ) : null}
      </Modal>
    </>
  );
}
