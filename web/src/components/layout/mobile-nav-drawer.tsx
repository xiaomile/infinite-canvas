import { Drawer } from "antd";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { navigationTools, type NavigationToolSlug } from "@/constant/navigation-tools";
import { useConfigStore } from "@/stores/use-config-store";
import { cn } from "@/lib/utils";

type MobileNavDrawerProps = {
    open: boolean;
    activeToolSlug?: NavigationToolSlug;
    onClose: () => void;
};

export function MobileNavDrawer({ open, activeToolSlug, onClose }: MobileNavDrawerProps) {
    const { t } = useTranslation();
    const imagePlatformUrl = useConfigStore((state) => state.config.imagePlatformUrl);
    const videoPlatformUrl = useConfigStore((state) => state.config.videoPlatformUrl);
    const externalNavUrls: Partial<Record<NavigationToolSlug, string>> = {
        image: imagePlatformUrl.trim(),
        video: videoPlatformUrl.trim(),
    };

    return (
        <Drawer title={t("topNav.navigation")} placement="left" size={280} open={open} onClose={onClose} className="md:hidden">
            <div className="space-y-1">
                {navigationTools.map((tool) => {
                    const Icon = tool.icon;
                    const active = tool.slug === activeToolSlug;
                    const externalUrl = externalNavUrls[tool.slug];
                    const className = cn(
                        "flex items-center gap-3 rounded-lg px-3 py-3 text-base transition",
                        active ? "bg-stone-100 font-medium text-stone-950 dark:bg-stone-800 dark:text-stone-100" : "text-stone-600 hover:bg-stone-100 hover:text-stone-950 dark:text-stone-300 dark:hover:bg-stone-800 dark:hover:text-stone-100",
                    );
                    const content = (
                        <>
                            <Icon className="size-5" />
                            <span>{t(`navigation.${tool.slug}`)}</span>
                        </>
                    );
                    if (externalUrl) {
                        return (
                            <a key={tool.slug} href={externalUrl} target="_blank" rel="noreferrer" onClick={onClose} className={className}>
                                {content}
                            </a>
                        );
                    }
                    return (
                        <Link key={tool.slug} to={`/${tool.slug}`} onClick={onClose} className={className}>
                            {content}
                        </Link>
                    );
                })}
            </div>
        </Drawer>
    );
}
