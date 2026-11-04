"use client";

import { EyeOutlined, FormOutlined } from "@ant-design/icons";
import { Button, Modal, Space, Table, message } from "antd";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Post } from "@/lib/clientUtil";
import {
  templateTypeName,
  type TemplateTypeOption,
} from "@/lib/templateType";
import { RuleDesign } from "./RuleDesign";

type TemplateRow = {
  id: number;
  name: string;
  type: string;
  rule: unknown;
};

function jsonText(rule: unknown) {
  return JSON.stringify(rule ?? {}, null, 2);
}

export function TemplatesTable({
  templates,
  typeOptions,
}: {
  templates: TemplateRow[];
  typeOptions: TemplateTypeOption[];
}) {
  const router = useRouter();
  const [viewing, setViewing] = useState<TemplateRow | null>(null);
  const [designing, setDesigning] = useState<TemplateRow | null>(null);

  const persistRule = async (rule: object, action: "save" | "delete") => {
    if (!designing) {
      return false;
    }
    try {
      await Post("/api/templates/update", {
        id: designing.id,
        type: designing.type,
        rule,
      });
      message.success(action === "delete" ? "已删除" : "已保存");
      setDesigning({ ...designing, rule });
      router.refresh();
      return true;
    } catch (error) {
      message.error(error instanceof Error ? error.message : "保存失败");
      return false;
    }
  };

  return (
    <>
      <Table
        className="rili-task-table"
        columns={[
          { title: "ID", dataIndex: "id", key: "id", width: 80 },
          { title: "名称", dataIndex: "name", key: "name" },
          {
            title: "类型",
            dataIndex: "type",
            key: "type",
            width: 120,
            render: (type: string) => templateTypeName(type, typeOptions),
          },
          {
            title: "操作",
            key: "actions",
            width: 240,
            render: (_: unknown, record: TemplateRow) => (
              <Space size="small">
                <Button
                  size="small"
                  color="green"
                  variant="solid"
                  icon={<FormOutlined />}
                  onClick={() => setDesigning(record)}
                >
                  设计
                </Button>
                <Button
                  size="small"
                  icon={<EyeOutlined />}
                  onClick={() => setViewing(record)}
                >
                  查看源数据
                </Button>
              </Space>
            ),
          },
        ]}
        rowClassName={(_, index) =>
          index % 2 === 0 ? "rili-task-row-odd" : "rili-task-row-even"
        }
        dataSource={templates}
        rowKey="id"
        pagination={false}
      />
      <Modal
        title={designing ? `设计：${designing.name}` : "设计"}
        open={designing !== null}
        onCancel={() => setDesigning(null)}
        footer={null}
        width={720}
        destroyOnHidden
      >
        {designing ? <RuleDesign rule={designing.rule} onChange={persistRule} /> : null}
      </Modal>
      <Modal
        title={viewing?.name ?? "模板"}
        open={viewing !== null}
        onCancel={() => setViewing(null)}
        footer={null}
        destroyOnHidden
      >
        <pre className="max-h-[60vh] overflow-auto rounded bg-neutral-50 p-3 text-sm whitespace-pre-wrap">
          {jsonText(viewing?.rule)}
        </pre>
      </Modal>
    </>
  );
}
