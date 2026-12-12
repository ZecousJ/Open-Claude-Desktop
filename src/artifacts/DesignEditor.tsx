import { useState } from "react";
import {
  ArrowRight,
  FileText,
  Hand,
  MousePointer2,
  Plus,
  Square,
  Table2 as Table,
  Type,
} from "../ui/glyphs";
import { t } from "../i18n";
import { editorMarkup } from "./blank-artifact-model";
import { Tool } from "./BlankArtifactTool";
import type { Props } from "./BlankArtifactEditor";
import "./blank-artifact.css";

type DesignEditorProps = Pick<
  Props,
  "content" | "onChange" | "readOnly" | "status"
>;

export function DesignEditor({
  content,
  onChange,
  readOnly,
  status,
}: DesignEditorProps) {
  const parsed = new DOMParser().parseFromString(content, "image/svg+xml"),
    root = parsed.documentElement;
  const valid =
      root.localName === "svg" && !parsed.querySelector("parsererror"),
    whiteboard = root.hasAttribute("data-claudex-whiteboard"),
    boards = valid
      ? [...root.querySelectorAll<SVGGElement>("g[data-artboard]")]
      : [];
  const [tool, setTool] = useState("select"),
    [zoom, setZoom] = useState(50),
    [properties, setProperties] = useState(false),
    [selected, setSelected] = useState<string>();
  const save = () =>
    onChange(new XMLSerializer().serializeToString(root) + "\n");
  const add = (kind: "artboard" | "text" | "rect" | "arrow" | "note") => {
    if (readOnly || !valid) return;
    const tag = {
      artboard: "g",
      text: "text",
      rect: "rect",
      arrow: "path",
      note: "g",
    }[kind];
    const element = parsed.createElementNS("http://www.w3.org/2000/svg", tag);
    const id = crypto.randomUUID();
    element.setAttribute("data-element-id", id);
    if (kind === "artboard") {
      element.setAttribute("data-artboard", String(boards.length + 1));
      element.setAttribute(
        "transform",
        `translate(${40 + boards.length * 40} ${40 + boards.length * 40})`,
      );
      element.innerHTML = '<rect width="800" height="600" fill="#fff"/>';
    } else {
      if (!whiteboard && !boards.length) return;
      const offset =
        40 * (root.querySelectorAll("[data-element-id]").length % 9);
      element.setAttribute(
        "transform",
        `translate(${80 + offset} ${100 + offset})`,
      );
      element.setAttribute("fill", kind === "text" ? "#202020" : "#c96442");
      if (kind === "text") {
        element.setAttribute("font-size", "28");
        element.textContent = t("Text");
      } else if (kind === "arrow") {
        element.setAttribute("d", "M0 10 H152 V0 L180 16 L152 32 V22 H0 Z");
      } else if (kind === "note") {
        element.setAttribute("fill", "#ffe589");
        element.innerHTML =
          '<rect width="220" height="160" rx="6"/><text x="18" y="40" font-size="24" fill="#202020"/>';
        element.querySelector("text")!.textContent = t("Note");
      } else {
        element.setAttribute("width", "200");
        element.setAttribute("height", "120");
      }
    }
    (kind === "artboard" || whiteboard ? root : boards[0]).append(element);
    setTool("select");
    if (kind === "text" || kind === "note") setProperties(true);
    setSelected(id);
    save();
  };
  const selectedElement = selected
    ? root.querySelector(`[data-element-id="${CSS.escape(selected)}"]`)
    : null;
  const textElement =
    selectedElement?.localName === "text"
      ? selectedElement
      : selectedElement?.querySelector(":scope > text");
  if (!valid)
    return (
      <div className="blank-editor-error">
        {t("This artifact cannot be edited as text.")}
      </div>
    );
  return (
    <div className="blank-design">
      <div
        className="blank-canvas-toolbar"
        role="toolbar"
        aria-label={t("Design actions")}
      >
        <div className="blank-tool-island">
          <span className="blank-page-label">{t("Page 1")}</span>
          <Tool
            label="Select"
            pressed={tool === "select"}
            onClick={() => setTool("select")}
          >
            <MousePointer2 size={14} />
          </Tool>
          <Tool
            label="Hand"
            pressed={tool === "hand"}
            onClick={() => setTool("hand")}
          >
            <Hand size={14} />
          </Tool>
          <Tool
            label="Text"
            disabled={readOnly || (!whiteboard && !boards.length)}
            onClick={() => add("text")}
          >
            <Type size={14} />
          </Tool>
          {whiteboard ? (
            <>
              <Tool
                label="Note"
                disabled={readOnly}
                onClick={() => add("note")}
              >
                <FileText size={14} />
              </Tool>
              <Tool
                label="Arrow"
                disabled={readOnly}
                onClick={() => add("arrow")}
              >
                <ArrowRight size={14} />
              </Tool>
            </>
          ) : (
            <Tool
              label="Artboard"
              disabled={readOnly}
              onClick={() => add("artboard")}
            >
              <Plus size={14} />
            </Tool>
          )}
          <Tool
            label="Rectangle"
            disabled={readOnly || (!whiteboard && !boards.length)}
            onClick={() => add("rect")}
          >
            <Square size={14} />
          </Tool>
        </div>
        <span className="blank-save-status">{status}</span>
        <div className="blank-tool-island">
          <Tool
            label="Properties"
            pressed={properties}
            onClick={() => setProperties(!properties)}
          >
            <Table size={14} />
          </Tool>
          <select
            aria-label={t("Zoom")}
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
          >
            {[25, 50, 75, 100].map((n) => (
              <option key={n} value={n}>
                {n}%
              </option>
            ))}
          </select>
        </div>
      </div>
      {!whiteboard && !boards.length ? (
        <div className="blank-canvas-empty">
          <p>
            {t(
              "This canvas has no artboards yet. Add one, or let Claudex add some.",
            )}
          </p>
          <button disabled={readOnly} onClick={() => add("artboard")}>
            {t("Add an artboard")}
          </button>
        </div>
      ) : (
        <div className="blank-design-workspace">
          <div
            className="blank-design-canvas"
            style={{ cursor: tool === "hand" ? "grab" : "default" }}
            onPointerDown={(event) => {
              const node = event.currentTarget,
                startX = event.clientX,
                startY = event.clientY,
                left = node.scrollLeft,
                top = node.scrollTop;
              if (tool === "select") {
                const item = (
                  event.target as Element
                ).closest<SVGGraphicsElement>("[data-element-id]");
                const id = item?.getAttribute("data-element-id");
                setSelected(id ?? undefined);
                if (!id || readOnly || !item) return;
                if (!(item.parentElement instanceof SVGGraphicsElement)) return;
                const inverse = item.parentElement.getScreenCTM()?.inverse();
                const source = root.querySelector(
                  `[data-element-id="${CSS.escape(id)}"]`,
                );
                if (!source || !inverse) return;
                const start = new DOMPoint(startX, startY).matrixTransform(
                  inverse,
                );
                const original = item.getAttribute("transform") ?? "";
                node.setPointerCapture(event.pointerId);
                node.onpointermove = (e) => {
                  const point = new DOMPoint(
                    e.clientX,
                    e.clientY,
                  ).matrixTransform(inverse);
                  item.setAttribute(
                    "transform",
                    `translate(${point.x - start.x} ${point.y - start.y}) ${original}`,
                  );
                };
                node.onlostpointercapture = () => {
                  node.onpointermove = node.onlostpointercapture = null;
                  if ((item.getAttribute("transform") ?? "") === original)
                    return;
                  const position = item.transform.baseVal.consolidate()?.matrix;
                  if (position) {
                    source.setAttribute(
                      "transform",
                      `matrix(${position.a} ${position.b} ${position.c} ${position.d} ${position.e} ${position.f})`,
                    );
                    save();
                  }
                };
                return;
              }
              node.setPointerCapture(event.pointerId);
              node.onpointermove = (e) => {
                node.scrollLeft = left - (e.clientX - startX);
                node.scrollTop = top - (e.clientY - startY);
              };
              node.onlostpointercapture = () => {
                node.onpointermove = node.onlostpointercapture = null;
              };
            }}
          >
            <div
              style={{
                width: `${((whiteboard ? 2400 : 1600) * zoom) / 100}px`,
                height: `${((whiteboard ? 1600 : 1200) * zoom) / 100}px`,
                background: whiteboard ? "#fff" : undefined,
              }}
              dangerouslySetInnerHTML={{ __html: editorMarkup(content) }}
            />
          </div>
          {properties && (
            <aside className="blank-properties">
              {selectedElement ? (
                <>
                  <label>
                    {t("Fill")}
                    <input
                      type="color"
                      disabled={readOnly}
                      value={selectedElement.getAttribute("fill") ?? "#c96442"}
                      onChange={(event) => {
                        selectedElement.setAttribute(
                          "fill",
                          event.target.value,
                        );
                        save();
                      }}
                    />
                  </label>
                  {textElement && (
                    <label>
                      {t("Text")}
                      <input
                        value={textElement.textContent ?? ""}
                        disabled={readOnly}
                        onChange={(event) => {
                          textElement.textContent = event.target.value;
                          save();
                        }}
                      />
                    </label>
                  )}
                  <button
                    disabled={readOnly}
                    onClick={() => {
                      selectedElement.remove();
                      setSelected(undefined);
                      save();
                    }}
                  >
                    {t("Delete")}
                  </button>
                </>
              ) : (
                <p>{t("Select an object")}</p>
              )}
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
