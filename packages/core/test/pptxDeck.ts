// A small PowerPoint deck written by hand, for the importer's unit tests and
// the browser tests (tools/e2e/web.mjs imports this file as it is).
import { zipSync } from "fflate";

// A small deck written by hand, as PowerPoint lays one out: a master with a
// title and a bulleted body style, a layout whose placeholders give the
// positions, and slides that fill them. A whole package, so LibreOffice opens
// it too (the browser tests draw it there).
const NS = `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"`;
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const rels = (list: [string, string, string][]) =>
  `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list
    .map(
      ([id, type, target]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`,
    )
    .join("")}</Relationships>`;
const xfrm = (x: number, y: number, w: number, h: number) =>
  `<a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm>`;
const ph = (type: string, idx?: number) =>
  `<p:nvSpPr><p:cNvPr id="2" name="x"/><p:cNvSpPr/><p:nvPr><p:ph type="${type}"${idx ? ` idx="${idx}"` : ""}/></p:nvPr></p:nvSpPr>`;

export function deck({ width = 12192000, height = 6858000 } = {}) {
  const enc = (s: string) => new TextEncoder().encode(s);
  const type = (part: string) => `application/vnd.openxmlformats-officedocument.${part}+xml`;
  const files: Record<string, string | Uint8Array> = {
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="emf" ContentType="image/x-emf"/><Override PartName="/ppt/presentation.xml" ContentType="${type("presentationml.presentation.main")}"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="${type("presentationml.slideMaster")}"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="${type("presentationml.slideLayout")}"/><Override PartName="/ppt/theme/theme1.xml" ContentType="${type("theme")}"/>${[1, 2, 3].map((n) => `<Override PartName="/ppt/slides/slide${n}.xml" ContentType="${type("presentationml.slide")}"/>`).join("")}</Types>`,
    "_rels/.rels": rels([["rId1", "officeDocument", "ppt/presentation.xml"]]),
    "ppt/presentation.xml": `<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId3"/><p:sldId id="258" r:id="rId4"/></p:sldIdLst><p:sldSz cx="${width}" cy="${height}"/></p:presentation>`,
    "ppt/_rels/presentation.xml.rels": rels([
      ["rId1", "slideMaster", "slideMasters/slideMaster1.xml"],
      ["rId5", "theme", "theme/theme1.xml"],
      ["rId2", "slide", "slides/slide1.xml"],
      ["rId3", "slide", "slides/slide2.xml"],
      ["rId4", "slide", "slides/slide3.xml"],
    ]),
    "ppt/theme/theme1.xml": `<a:theme ${NS}><a:themeElements>
      <a:clrScheme name="t"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1F2A44"/></a:dk2><a:lt2><a:srgbClr val="EEEEEE"/></a:lt2><a:accent1><a:srgbClr val="4472C4"/></a:accent1></a:clrScheme>
      <a:fontScheme name="f"><a:majorFont><a:latin typeface="Georgia"/></a:majorFont><a:minorFont><a:latin typeface="Verdana"/></a:minorFont></a:fontScheme>
    </a:themeElements></a:theme>`,
    "ppt/slideMasters/slideMaster1.xml": `<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:schemeClr val="bg2"/></a:solidFill></p:bgPr></p:bg><p:spTree>
        <p:sp>${ph("title")}<p:spPr>${xfrm(838200, 365125, 10515600, 1325563)}</p:spPr><p:txBody><a:bodyPr anchor="ctr"/><a:p/></p:txBody></p:sp>
        <p:sp>${ph("body", 1)}<p:spPr>${xfrm(838200, 1825625, 10515600, 4351338)}</p:spPr><p:txBody><a:bodyPr/><a:p/></p:txBody></p:sp>
        <p:sp><p:nvSpPr><p:cNvPr id="9" name="bar"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(0, 6400800, 12192000, 457200)}<a:solidFill><a:schemeClr val="accent1"/></a:solidFill></p:spPr></p:sp>
      </p:spTree></p:cSld>
      <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2"/>
      <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId2"/></p:sldLayoutIdLst>
      <p:txStyles>
        <p:titleStyle><a:lvl1pPr algn="ctr"><a:defRPr sz="4400"><a:solidFill><a:schemeClr val="tx2"/></a:solidFill><a:latin typeface="+mj-lt"/></a:defRPr></a:lvl1pPr></p:titleStyle>
        <p:bodyStyle><a:lvl1pPr><a:buChar char="•"/><a:defRPr sz="2800"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill></a:defRPr></a:lvl1pPr></p:bodyStyle>
        <p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle>
      </p:txStyles></p:sldMaster>`,
    "ppt/slideMasters/_rels/slideMaster1.xml.rels": rels([
      ["rId1", "theme", "../theme/theme1.xml"],
      ["rId2", "slideLayout", "../slideLayouts/slideLayout1.xml"],
    ]),
    "ppt/slideLayouts/slideLayout1.xml": `<p:sldLayout ${NS}><p:cSld><p:spTree>
        <p:sp>${ph("title")}<p:spPr/><p:txBody><a:bodyPr/><a:p/></p:txBody></p:sp>
        <p:sp>${ph("body", 1)}<p:spPr>${xfrm(838200, 2000000, 10515600, 4000000)}</p:spPr><p:txBody><a:bodyPr/><a:p/></p:txBody></p:sp>
      </p:spTree></p:cSld></p:sldLayout>`,
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels": rels([
      ["rId1", "slideMaster", "../slideMasters/slideMaster1.xml"],
    ]),
    // 1: a title and bullets, in placeholders; a picture; a fade, and on after 5 s
    "ppt/slides/slide1.xml": `<p:sld ${NS}><p:cSld><p:spTree>
        <p:sp>${ph("title")}<p:spPr/><p:txBody><a:bodyPr/><a:p><a:r><a:rPr lang="en-US"/><a:t>Welcome &amp; Worship</a:t></a:r></a:p></p:txBody></p:sp>
        <p:sp>${ph("body", 1)}<p:spPr/><p:txBody><a:bodyPr/><a:p><a:r><a:t>First point</a:t></a:r></a:p><a:p><a:pPr><a:buNone/></a:pPr><a:r><a:t>No bullet</a:t></a:r></a:p><a:p><a:r><a:t>Line one</a:t></a:r><a:br/><a:r><a:t>line two</a:t></a:r></a:p></p:txBody></p:sp>
        <p:pic><p:nvPicPr><p:cNvPr id="4" name="p"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/></p:blipFill><p:spPr>${xfrm(9144000, 0, 3048000, 1714500)}</p:spPr></p:pic>
        <p:pic><p:nvPicPr><p:cNvPr id="5" name="e"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId3"/></p:blipFill><p:spPr>${xfrm(0, 0, 100, 100)}</p:spPr></p:pic>
      </p:spTree></p:cSld><p:transition spd="fast" advTm="5000"><p:fade/></p:transition></p:sld>`,
    "ppt/slides/_rels/slide1.xml.rels": rels([
      ["rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"],
      ["rId2", "image", "../media/image1.png"],
      ["rId3", "image", "../media/image2.emf"],
    ]),
    // 2: hidden in the show
    "ppt/slides/slide2.xml": `<p:sld ${NS} show="0"><p:cSld><p:spTree/></p:cSld></p:sld>`,
    "ppt/slides/_rels/slide2.xml.rels": rels([
      ["rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"],
    ]),
    // 3: its own gradient background, a text box of its own (bold, right, white, bottom), a group, a chart
    "ppt/slides/slide3.xml": `<p:sld ${NS}><p:cSld><p:bg><p:bgPr><a:gradFill><a:gsLst><a:gs pos="100000"><a:srgbClr val="000000"/></a:gs><a:gs pos="0"><a:srgbClr val="1F2A44"><a:lumMod val="50000"/></a:srgbClr></a:gs></a:gsLst><a:lin ang="5400000"/></a:gradFill></p:bgPr></p:bg><p:spTree>
        <p:sp><p:nvSpPr><p:cNvPr id="2" name="t"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(6096000, 3429000, 6096000, 3429000)}</p:spPr><p:txBody><a:bodyPr anchor="b" lIns="0"/><a:p><a:pPr algn="r"/><a:r><a:rPr sz="3600" b="1" i="1"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:latin typeface="Arial"/></a:rPr><a:t>Amen</a:t></a:r></a:p></p:txBody></p:sp>
        <p:grpSp><p:nvGrpSpPr><p:cNvPr id="3" name="g"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="1000000" y="1000000"/><a:ext cx="2000000" cy="2000000"/><a:chOff x="0" y="0"/><a:chExt cx="1000000" cy="1000000"/></a:xfrm></p:grpSpPr>
          <p:sp><p:nvSpPr><p:cNvPr id="4" name="in"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(500000, 0, 500000, 500000)}<a:solidFill><a:srgbClr val="FF0000"><a:alpha val="50000"/></a:srgbClr></a:solidFill></p:spPr></p:sp>
        </p:grpSp>
        <p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="5" name="c"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"/></a:graphic></p:graphicFrame>
      </p:spTree></p:cSld></p:sld>`,
    "ppt/slides/_rels/slide3.xml.rels": rels([
      ["rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"],
    ]),
    "ppt/media/image1.png": new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
    "ppt/media/image2.emf": new Uint8Array([1, 0, 0, 0]),
  };
  return zipSync(
    Object.fromEntries(
      Object.entries(files).map(([k, v]) => [k, typeof v === "string" ? enc(v) : v]),
    ),
  );
}
