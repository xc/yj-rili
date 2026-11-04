"use client";

import {
  DeleteOutlined,
  EditOutlined,
  HolderOutlined,
  MinusCircleOutlined,
  PlusOutlined,
} from "@ant-design/icons";
import { Button, Form, Input, InputNumber, Modal, Select, Space, Table, message } from "antd";
import { useState } from "react";

const existExtraFields = [{ key: "minTime", label: "最短时间" }] as const;

type ExistExtraKey = (typeof existExtraFields)[number]["key"];

type ExistEditor = {
  id: string;
  ruleName: string;
  area: string;
  objectName: string;
  extras: Partial<Record<ExistExtraKey, number | null>>;
  isNew?: boolean;
};

type SequenceStep = {
  key: string;
  area: string;
  objectName: string;
  extra: Record<string, unknown>;
};

type SequenceEditor = {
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

function templateRules(rule: unknown) {
  return ruleContentOf(rule).flatMap((item, index) => {
    if (!item || typeof item !== "object") {
      return [];
    }
    const type = "type" in item && typeof item.type === "string" ? item.type : "";
    const ruleName =
      "ruleName" in item && typeof item.ruleName === "string" ? item.ruleName : "";
    return [{ id: itemId(item, index), type, ruleName: ruleName || "—" }];
  });
}

function readExistEditor(rule: unknown, ruleId: string): ExistEditor | null {
  const item = ruleContentOf(rule).find(
    (entry, index) => entry && typeof entry === "object" && itemId(entry, index) === ruleId,
  );
  if (!item || typeof item !== "object" || !("type" in item) || item.type !== "exist") {
    return null;
  }
  const condition =
    "condition" in item && item.condition && typeof item.condition === "object" && !Array.isArray(item.condition)
      ? item.condition
      : {};
  const area = "area" in condition && typeof condition.area === "string" ? condition.area : "";
  const objectName =
    "objectName" in condition && typeof condition.objectName === "string" ? condition.objectName : "";
  const ruleName = "ruleName" in item && typeof item.ruleName === "string" ? item.ruleName : "";
  const extras: ExistEditor["extras"] = {};
  if ("minTime" in condition && typeof condition.minTime === "number") {
    extras.minTime = condition.minTime;
  }
  return { id: ruleId, ruleName, area, objectName, extras };
}

function readSequenceEditor(rule: unknown, ruleId: string): SequenceEditor | null {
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

function nextRuleId(rule: unknown) {
  let max = 0;
  for (const [index, item] of ruleContentOf(rule).entries()) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const id = Number(itemId(item, index));
    if (Number.isInteger(id) && id > max) {
      max = id;
    }
  }
  return String(max + 1);
}

function ruleObject(rule: unknown) {
  return rule && typeof rule === "object" && !Array.isArray(rule) ? rule : {};
}

export function RuleDesign({
  rule,
  onChange,
}: {
  rule: unknown;
  onChange: (rule: object, action: "save" | "delete") => boolean | void | Promise<boolean | void>;
}) {
  const [existEditor, setExistEditor] = useState<ExistEditor | null>(null);
  const [sequenceEditor, setSequenceEditor] = useState<SequenceEditor | null>(null);
  const [stepDraft, setStepDraft] = useState<StepDraft | null>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [addType, setAddType] = useState<"exist" | "sequence" | "">("");
  const [saving, setSaving] = useState(false);

  const designRules = templateRules(rule);

  const commit = async (next: object, action: "save" | "delete") => {
    setSaving(true);
    try {
      const saved = await onChange(next, action);
      return saved !== false;
    } catch (error) {
      message.error(error instanceof Error ? error.message : "保存失败");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const openAdd = () => {
    if (addType !== "exist" && addType !== "sequence") {
      message.error("请选择类型");
      return;
    }
    const id = nextRuleId(rule);
    if (addType === "exist") {
      setExistEditor({ id, ruleName: "", area: "", objectName: "", extras: {}, isNew: true });
      return;
    }
    setSequenceEditor({ id, ruleName: "", steps: [], isNew: true });
  };

  const openNewStep = () => {
    setStepDraft({ key: `new-${Date.now()}`, area: "", objectName: "" });
  };

  const openRuleEdit = (ruleId: string) => {
    const exist = readExistEditor(rule, ruleId);
    if (exist) {
      setExistEditor(exist);
      return;
    }
    const sequence = readSequenceEditor(rule, ruleId);
    if (sequence) {
      setSequenceEditor(sequence);
    }
  };

  const moveStep = (fromKey: string, toKey: string) => {
    if (!fromKey || fromKey === toKey) {
      return;
    }
    setSequenceEditor((current) => {
      if (!current) {
        return current;
      }
      const from = current.steps.findIndex((step) => step.key === fromKey);
      const to = current.steps.findIndex((step) => step.key === toKey);
      if (from < 0 || to < 0) {
        return current;
      }
      const steps = [...current.steps];
      const [moved] = steps.splice(from, 1);
      steps.splice(to, 0, moved);
      return { ...current, steps };
    });
  };

  const onSaveExist = async () => {
    if (!existEditor) {
      return;
    }
    const current = ruleObject(rule);
    const ruleName = existEditor.ruleName.trim();
    const area = existEditor.area.trim();
    const objectName = existEditor.objectName.trim();
    if (!ruleName) {
      message.error("请填写名称");
      return;
    }
    if (!area) {
      message.error("请填写区域");
      return;
    }
    if (!objectName) {
      message.error("请填写对象");
      return;
    }
    if ("minTime" in existEditor.extras && existEditor.extras.minTime == null) {
      message.error("请填写最短时间");
      return;
    }

    const content = ruleContentOf(current);
    const ruleContent = existEditor.isNew
      ? [
          ...content,
          {
            id: existEditor.id,
            type: "exist",
            ruleName,
            condition: {
              area,
              objectName,
              ...("minTime" in existEditor.extras ? { minTime: existEditor.extras.minTime } : {}),
            },
          },
        ]
      : content.map((item, index) => {
          if (!item || typeof item !== "object" || itemId(item, index) !== existEditor.id) {
            return item;
          }
          const condition: Record<string, unknown> =
            "condition" in item &&
            item.condition &&
            typeof item.condition === "object" &&
            !Array.isArray(item.condition)
              ? { ...(item.condition as Record<string, unknown>) }
              : {};
          condition.area = area;
          condition.objectName = objectName;
          if ("minTime" in existEditor.extras) {
            condition.minTime = existEditor.extras.minTime;
          } else {
            delete condition.minTime;
          }
          return { ...item, ruleName, condition };
        });

    if (await commit({ ...current, ruleContent }, "save")) {
      setExistEditor(null);
    }
  };

  const onSaveSequence = async () => {
    if (!sequenceEditor) {
      return;
    }
    const current = ruleObject(rule);
    const ruleName = sequenceEditor.ruleName.trim();
    if (!ruleName) {
      message.error("请填写名称");
      return;
    }
    if (sequenceEditor.steps.some((step) => !step.area.trim() || !step.objectName.trim())) {
      message.error("请填写区域和对象");
      return;
    }

    const condition = sequenceEditor.steps.map((step) => ({
      area: step.area.trim(),
      objectName: step.objectName.trim(),
      ...step.extra,
    }));
    const content = ruleContentOf(current);
    const ruleContent = sequenceEditor.isNew
      ? [...content, { id: sequenceEditor.id, type: "sequence", ruleName, condition }]
      : content.map((item, index) => {
          if (!item || typeof item !== "object" || itemId(item, index) !== sequenceEditor.id) {
            return item;
          }
          return { ...item, ruleName, condition };
        });

    if (await commit({ ...current, ruleContent }, "save")) {
      setSequenceEditor(null);
      setStepDraft(null);
    }
  };

  const onSaveStep = () => {
    if (!stepDraft) {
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
    setSequenceEditor((current) => {
      if (!current) {
        return current;
      }
      const exists = current.steps.some((step) => step.key === stepDraft.key);
      if (!exists) {
        return {
          ...current,
          steps: [...current.steps, { key: stepDraft.key, area, objectName, extra: {} }],
        };
      }
      return {
        ...current,
        steps: current.steps.map((step) =>
          step.key === stepDraft.key ? { ...step, area, objectName } : step,
        ),
      };
    });
    setStepDraft(null);
  };

  const onDeleteStep = (key: string) => {
    Modal.confirm({
      title: "确认删除",
      content: "确定删除该条件吗？",
      okText: "删除",
      okType: "danger",
      cancelText: "取消",
      zIndex: 2000,
      onOk: () => {
        setSequenceEditor((current) => {
          if (!current) {
            return current;
          }
          return { ...current, steps: current.steps.filter((step) => step.key !== key) };
        });
      },
    });
  };

  const onDeleteRule = (ruleId: string, ruleName: string) => {
    const current = ruleObject(rule);
    if (!("ruleContent" in current) || !Array.isArray(current.ruleContent)) {
      return;
    }
    const ruleContent: unknown[] = current.ruleContent;
    Modal.confirm({
      title: "确认删除",
      content: `确定删除规则「${ruleName}」吗？`,
      okText: "删除",
      okType: "danger",
      cancelText: "取消",
      zIndex: 2000,
      onOk: async () => {
        const next = {
          ...current,
          ruleContent: ruleContent.filter((item: unknown) => {
            if (!item || typeof item !== "object" || !("id" in item)) {
              return true;
            }
            return item.id !== ruleId;
          }),
        };
        await commit(next, "delete");
      },
    });
  };

  return (
    <>
      <Table
        className="rili-task-table"
        size="small"
        pagination={false}
        dataSource={designRules}
        rowKey="id"
        locale={{ emptyText: "暂无规则" }}
        columns={[
          { title: "ID", dataIndex: "id", key: "id", width: 80 },
          {
            title: "类型",
            dataIndex: "type",
            key: "type",
            width: 100,
            render: (type: string) =>
              type === "exist" ? "存在" : type === "sequence" ? "序列" : type || "—",
          },
          { title: "名称", dataIndex: "ruleName", key: "ruleName" },
          {
            title: "操作",
            key: "actions",
            width: 160,
            render: (_: unknown, record: { id: string; ruleName: string }) => (
              <Space size="small">
                <Button
                  size="small"
                  icon={<EditOutlined />}
                  onClick={() => openRuleEdit(record.id)}
                >
                  编辑
                </Button>
                <Button
                  size="small"
                  danger
                  icon={<DeleteOutlined />}
                  onClick={() => onDeleteRule(record.id, record.ruleName)}
                >
                  删除
                </Button>
              </Space>
            ),
          },
        ]}
      />
      <div className="mt-3 flex items-center justify-end gap-2">
        <Select
          className="w-32"
          placeholder="类型"
          value={addType || undefined}
          onChange={setAddType}
          options={[
            { value: "exist", label: "存在" },
            { value: "sequence", label: "序列" },
          ]}
        />
        <Button type="primary" icon={<PlusOutlined />} aria-label="添加规则" onClick={openAdd} />
      </div>
      <Modal
        title={
          existEditor ? (existEditor.isNew ? "添加：存在" : `编辑：${existEditor.ruleName}`) : "编辑规则"
        }
        open={existEditor !== null}
        onOk={onSaveExist}
        onCancel={() => {
          if (!saving) {
            setExistEditor(null);
          }
        }}
        confirmLoading={saving}
        okText="保存"
        cancelText="取消"
        zIndex={1200}
        destroyOnHidden
      >
        {existEditor ? (
          <Form layout="vertical" requiredMark>
            <Form.Item label="名称" required>
              <Input
                value={existEditor.ruleName}
                placeholder="请输入名称"
                onChange={(event) =>
                  setExistEditor({ ...existEditor, ruleName: event.target.value })
                }
              />
            </Form.Item>
            <Form.Item label="区域" required>
              <Input
                value={existEditor.area}
                placeholder="请输入区域"
                onChange={(event) =>
                  setExistEditor({ ...existEditor, area: event.target.value })
                }
              />
            </Form.Item>
            <Form.Item label="对象" required>
              <Input
                value={existEditor.objectName}
                placeholder="请输入对象"
                onChange={(event) =>
                  setExistEditor({ ...existEditor, objectName: event.target.value })
                }
              />
            </Form.Item>
            {existExtraFields
              .filter((field) => field.key in existEditor.extras)
              .map((field) => (
                <Form.Item key={field.key} label={field.label}>
                  <div className="flex gap-2">
                    <InputNumber
                      className="w-full"
                      min={0}
                      value={existEditor.extras[field.key]}
                      placeholder={`请输入${field.label}`}
                      onChange={(value) =>
                        setExistEditor({
                          ...existEditor,
                          extras: {
                            ...existEditor.extras,
                            [field.key]: typeof value === "number" ? value : null,
                          },
                        })
                      }
                    />
                    <Button
                      icon={<MinusCircleOutlined />}
                      aria-label={`移除${field.label}`}
                      onClick={() => {
                        const extras = { ...existEditor.extras };
                        delete extras[field.key];
                        setExistEditor({ ...existEditor, extras });
                      }}
                    />
                  </div>
                </Form.Item>
              ))}
            {existExtraFields.some((field) => !(field.key in existEditor.extras)) ? (
              <Select
                className="w-40"
                placeholder="添加"
                value={undefined}
                options={existExtraFields
                  .filter((field) => !(field.key in existEditor.extras))
                  .map((field) => ({ value: field.key, label: field.label }))}
                onChange={(key: ExistExtraKey) =>
                  setExistEditor({
                    ...existEditor,
                    extras: { ...existEditor.extras, [key]: null },
                  })
                }
              />
            ) : null}
          </Form>
        ) : null}
      </Modal>
      <Modal
        title={
          sequenceEditor
            ? sequenceEditor.isNew
              ? "添加：序列"
              : `编辑：${sequenceEditor.ruleName}`
            : "编辑规则"
        }
        open={sequenceEditor !== null}
        onOk={onSaveSequence}
        onCancel={() => {
          if (!saving) {
            setSequenceEditor(null);
            setStepDraft(null);
          }
        }}
        confirmLoading={saving}
        okText="保存"
        cancelText="取消"
        width={720}
        zIndex={1200}
        destroyOnHidden
      >
        {sequenceEditor ? (
          <>
            <Form layout="vertical" requiredMark>
              <Form.Item label="名称" required>
                <Input
                  value={sequenceEditor.ruleName}
                  placeholder="请输入名称"
                  onChange={(event) =>
                    setSequenceEditor({ ...sequenceEditor, ruleName: event.target.value })
                  }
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
          dataSource={sequenceEditor?.steps ?? []}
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
