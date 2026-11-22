"use client";

import {
  DeleteOutlined,
  EditOutlined,
  MinusCircleOutlined,
  PlusOutlined,
} from "@ant-design/icons";
import { Button, Form, Input, InputNumber, Modal, Select, Space, Table, message } from "antd";
import { useState } from "react";
import { SequenceDesign, readSequenceEditor, type SequenceEditor } from "./SequenceDesign";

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
            render: (_: unknown, record: { id: string; type: string; ruleName: string }) => (
              <Space size="small">
                <Button
                  size="small"
                  icon={<EditOutlined />}
                  onClick={() => openRuleEdit(record.id)}
                >
                  {record.type === "sequence" ? "设计" : "编辑"}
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
      <SequenceDesign
        rule={rule}
        editor={sequenceEditor}
        onEditorChange={setSequenceEditor}
        onClose={() => setSequenceEditor(null)}
        onCommit={commit}
      />
    </>
  );
}
