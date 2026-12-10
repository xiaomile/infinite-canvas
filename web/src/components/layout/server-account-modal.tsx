import { useEffect, useState } from "react";
import { Button, Form, Input, Modal, Typography, message } from "antd";
import { LogOut } from "lucide-react";
import { useTranslation } from "react-i18next";

import { login, logout } from "@/services/api/server-auth";
import { STSAT_BASE_URL } from "@/constant/runtime-config";
import { claimLegacyAccountData, getLegacyAccountDataSummary, type LegacyAccountDataSummary } from "@/services/legacy-account-data";
import { useUserStore } from "@/stores/use-user-store";

type ServerAccountModalProps = {
    open: boolean;
    onClose: () => void;
};

type LoginFormValues = {
    username: string;
    password: string;
};

export function ServerAccountModal({ open, onClose }: ServerAccountModalProps) {
    const { t } = useTranslation();
    const [form] = Form.useForm<LoginFormValues>();
    const [messageApi, contextHolder] = message.useMessage();
    const serverAccount = useUserStore((state) => state.serverAccount);
    const setServerAccount = useUserStore((state) => state.setServerAccount);
    const clearServerAccount = useUserStore((state) => state.clearServerAccount);
    const sessionId = useUserStore((state) => state.sessionId);
    const [loading, setLoading] = useState(false);
    const [legacySummary, setLegacySummary] = useState<LegacyAccountDataSummary | null>(null);
    const [modalApi, modalContextHolder] = Modal.useModal();

    useEffect(() => {
        let active = true;
        setLegacySummary(null);
        if (open && serverAccount && sessionId) {
            void getLegacyAccountDataSummary().then((summary) => {
                if (active) setLegacySummary(summary);
            }).catch((error) => {
                if (active) messageApi.error(error instanceof Error ? error.message : "读取旧数据失败");
            });
        }
        return () => { active = false; };
    }, [open, serverAccount, sessionId, messageApi]);

    const handleClaim = async () => {
        if (loading || !legacySummary) return;
        setLoading(true);
        try {
            const confirmed = await modalApi.confirm({
                title: "认领旧共享数据",
                content: `将 ${legacySummary.canvases} 个画布、${legacySummary.assets} 个素材、${legacySummary.imageLogs} 条图片生成日志、${legacySummary.videoLogs} 条视频生成日志认领到当前账号。已有同 ID 数据优先保留，旧库不删除；认领成功后其他账号无法再次认领。`,
                okText: "确认认领",
                cancelText: "取消",
            });
            if (confirmed) await claimLegacyAccountData();
        } catch (error) {
            messageApi.error(error instanceof Error ? error.message : "认领失败，请重试");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (open) form.setFieldsValue({ username: serverAccount?.username, password: "" });
    }, [open, form, serverAccount]);

    const handleLogin = async (values: LoginFormValues) => {
        if (loading) return;
        if (!STSAT_BASE_URL) {
            messageApi.error(t("serverAccount.notConfigured"));
            return;
        }
        setLoading(true);
        try {
            const result = await login(values.username.trim(), values.password);
            if (!result.success || !result.sessionId || !result.username) {
                messageApi.error(result.message || t("serverAccount.loginFailed"));
                return;
            }
            await setServerAccount({
                serverUrl: STSAT_BASE_URL,
                username: result.username,
                realname: result.realname || "",
                role: result.role || "",
                brand: result.brand || "",
            }, result.sessionId, result.brandToken);
            messageApi.success(t("serverAccount.loginSuccess"));
            onClose();
        } catch (error) {
            messageApi.error(error instanceof Error && error.message === "STSAT_BASE_URL_NOT_CONFIGURED" ? t("serverAccount.notConfigured") : t("serverAccount.loginFailed"));
        } finally {
            setLoading(false);
        }
    };

    const handleLogout = async () => {
        if (loading) return;
        setLoading(true);
        try {
            if (sessionId) await logout(sessionId);
            messageApi.success(t("serverAccount.logoutSuccess"));
        } catch {
            messageApi.warning(t("serverAccount.logoutFailed"));
        } finally {
            await clearServerAccount();
            form.resetFields();
            setLoading(false);
        }
    };

    return (
        <Modal
            title={t("serverAccount.title")}
            open={open}
            onCancel={() => { if (!loading) onClose(); }}
            closable={!loading}
            maskClosable={!loading}
            keyboard={!loading}
            confirmLoading={loading}
            footer={
                serverAccount ? (
                    <Button icon={<LogOut className="size-4" />} onClick={() => void handleLogout()} loading={loading}>
                        {t("serverAccount.logout")}
                    </Button>
                ) : undefined
            }
            width={420}
        >
            {contextHolder}
            {modalContextHolder}
            {serverAccount ? (
                <Typography.Paragraph className="!mb-0">
                    {t("serverAccount.loggedInAs", { realname: serverAccount.realname || serverAccount.username, username: serverAccount.username })}
                    {serverAccount.brand ? ` · ${t("serverAccount.brand")}: ${serverAccount.brand}` : ""}
                </Typography.Paragraph>
            ) : null}
            {serverAccount && legacySummary ? (
                <div className="mt-4">
                    <Typography.Paragraph>
                        检测到旧共享数据：{legacySummary.canvases} 个画布、{legacySummary.assets} 个素材、{legacySummary.imageLogs} 条图片生成日志、{legacySummary.videoLogs} 条视频生成日志。
                    </Typography.Paragraph>
                    <Button onClick={() => void handleClaim()} loading={loading}>认领到当前账号</Button>
                </div>
            ) : null}
            <Form form={form} layout="vertical" disabled={loading} onFinish={(values) => void handleLogin(values)} className="mt-2">
                <Form.Item name="username" label={t("serverAccount.username")} rules={[{ required: true }]}>
                    <Input autoComplete="username" />
                </Form.Item>
                <Form.Item name="password" label={t("serverAccount.password")} rules={[{ required: true }]}>
                    <Input.Password autoComplete="current-password" />
                </Form.Item>
                <Button type="primary" htmlType="submit" block loading={loading} disabled={!STSAT_BASE_URL}>
                    {t("serverAccount.login")}
                </Button>
            </Form>
        </Modal>
    );
}
