import type { WebCardData } from "@/lib/canvas/web-card";
import type { AiConfig } from "@/stores/use-config-store";
import type { NodeGenerationContext } from "@/components/canvas/canvas-node-generation";

export type CanvasGenerationSnapshot = {
    mode: CanvasGenerationMode;
    config: Pick<AiConfig, "model" | "quality" | "size" | "background" | "count" | "systemPrompt" | "reasoningEffort" | "audioVoice" | "audioFormat" | "audioSpeed" | "audioInstructions" | "videoSeconds" | "vquality" | "videoGenerateAudio" | "videoWatermark" | "videoMode">;
    context: NodeGenerationContext;
};
export type CanvasListSource = { batchId: string; listNodeId: string; rowId: string; rowNumber: number; fileName: string; sheetName: string; configNodeId: string };

export type Position = {
    x: number;
    y: number;
};

export type ViewportTransform = {
    x: number;
    y: number;
    k: number;
};

export enum CanvasNodeType {
    Image = "image",
    Text = "text",
    Config = "config",
    Video = "video",
    Audio = "audio",
    Group = "group",
    List = "list",
}

// Node types are open strings: built-ins use CanvasNodeType and plugins use "<pluginId>:<name>".
export type CanvasNodeTypeId = CanvasNodeType | (string & {});

export type CanvasNodeStatus = "idle" | "success" | "loading" | "error";
export type CanvasGenerationMode = "text" | "image" | "video" | "audio";
export type CanvasImageGenerationType = "generation" | "edit";

export type CanvasNodeImage = {
    id: string;
    status: CanvasNodeStatus;
    errorDetails?: string;
    content: string;
    storageKey?: string;
    naturalWidth: number;
    naturalHeight: number;
    bytes: number;
    mimeType: string;
    generationId?: string;
};

export type CanvasNodeText = {
    id: string;
    status: CanvasNodeStatus;
    errorDetails?: string;
    content: string;
};

export type CanvasListValue = string | number | boolean | null;
export type CanvasListRow = { id: string; rowNumber: number; values: Record<string, CanvasListValue> };
export type CanvasListData = { fileName: string; sheetName: string; columns: string[]; rows: CanvasListRow[] };

export type CanvasListBatchRow = {
    rowId: string;
    rowNumber: number;
    status: "pending" | "running" | "success" | "error" | "stopped";
    resultNodeIds: string[];
    errorDetails?: string;
};
export type CanvasListBatch = {
    id: string;
    configNodeId: string;
    status: "running" | "stopping" | "completed" | "stopped" | "interrupted";
    rows: CanvasListBatchRow[];
};

export type CanvasNodeMetadata = {
    webCard?: WebCardData;
    listSource?: CanvasListSource;
    generationSnapshot?: CanvasGenerationSnapshot;
    listData?: CanvasListData;
    listBatch?: CanvasListBatch;
    content?: string;
    composerContent?: string;
    prompt?: string;
    status?: CanvasNodeStatus;
    errorDetails?: string;
    fontSize?: number;
    generationMode?: CanvasGenerationMode;
    generationType?: CanvasImageGenerationType;
    model?: string;
    reasoningEffort?: "auto" | "low" | "medium" | "high" | "xhigh";
    size?: string;
    quality?: string;
    background?: string;
    count?: number;
    textCount?: number;
    texts?: CanvasNodeText[];
    primaryTextId?: string;
    seconds?: string;
    vquality?: string;
    generateAudio?: string;
    watermark?: string;
    videoMode?: string;
    audioVoice?: string;
    audioFormat?: string;
    audioSpeed?: string;
    audioInstructions?: string;
    references?: string[];
    naturalWidth?: number;
    naturalHeight?: number;
    freeResize?: boolean;
    images?: CanvasNodeImage[];
    primaryImageId?: string;
    generationId?: string;
    storageKey?: string;
    mimeType?: string;
    bytes?: number;
    durationMs?: number;
    videoTaskId?: string;
    videoTaskProvider?: "openai" | "gemini";
    groupId?: string;
    interactive?: boolean; // Plugin node interaction/move state; see CanvasNodeDefinition.interactionToggle.
};

export type CanvasNodeData = {
    id: string;
    type: CanvasNodeTypeId;
    title: string;
    position: Position;
    width: number;
    height: number;
    metadata?: CanvasNodeMetadata;
};

export type CanvasConnection = {
    id: string;
    fromNodeId: string;
    toNodeId: string;
};

export type CanvasAssistantReference = {
    id: string;
    type: CanvasNodeTypeId;
    title: string;
    dataUrl?: string;
    storageKey?: string;
    text?: string;
};

export type CanvasAssistantImage = {
    id: string;
    dataUrl: string;
    storageKey?: string;
    prompt: string;
};

export type CanvasAssistantMessage = {
    id: string;
    role: "user" | "assistant" | "system" | "tool" | "error";
    title?: string;
    text: string;
    meta?: string;
    detail?: unknown;
    references?: CanvasAssistantReference[];
};

export type CanvasAssistantSession = {
    id: string;
    title: string;
    messages: CanvasAssistantMessage[];
    createdAt: string;
    updatedAt: string;
};

export type ConnectionHandle = {
    nodeId: string;
    handleType: "source" | "target";
};

export type SelectionBox = {
    startWorldX: number;
    startWorldY: number;
    currentWorldX: number;
    currentWorldY: number;
    additive: boolean;
    initialSelectedNodeIds: string[];
};

export type ContextMenuState =
    | {
          type: "node";
          x: number;
          y: number;
          nodeId: string;
      }
    | {
          type: "connection";
          x: number;
          y: number;
          connectionId: string;
      };
