"""Build the standalone casting renderer from V2.8's portrait engine."""
from pathlib import Path


def make(src28: Path) -> str:
    """Inline only the geometry, deformation, and WebGL/CPU rendering code."""
    source = (Path(src28) / "core" / "portraits.js").read_text(encoding="utf-8")
    adapter = Path(__file__).with_name("engine_adapter.js").read_text(encoding="utf-8")
    contour = Path(__file__).with_name("portrait-edge.js").read_text(encoding="utf-8")
    cuts = Path(__file__).with_name("hair.js").read_text(encoding="utf-8")
    links = Path(__file__).with_name("linkage.js")
    linkage = links.read_text(encoding="utf-8")

    def section(start: str, stop: str) -> str:
        if source.count(start) != 1 or source.count(stop) != 1:
            raise ValueError(f"Unexpected portraits.js format at {start!r} / {stop!r}")
        left = source.index(start)
        return source[left:source.index(stop, left)]

    # Keep the original mesh support for every vertex, including the skin.
    # Calibrated puzzles always use the untouched legacy hair forces.
    hair = section("function hairField(", "// A two-light portrait set.")
    anchor = "const hair=Math.max(crown,ends)*extent;"
    assert hair.count(anchor)==1 and hair.count("z,add){")==1
    hair = hair.replace("z,add){", "z,add,edge){").replace(anchor,anchor+'''
  if(p.precise){
    sculptHair(p,side,x,y,z,add,edge);
    return hair;
  }''')
    surface = section("function buildSurface(", "// One entry per pose.")
    # Yield between complete row batches. A draw can finish the same builder
    # synchronously if the player starts editing before the idle pass finishes.
    row_loop = "for(let row=0;row<rows;row++){"
    assert surface.count(row_loop) == 1
    surface = surface.replace("function buildSurface(", "function* buildSurface(").replace(
        row_loop, row_loop + "\n    if(row && row%4===0)yield;")
    marker = "});\n        weightsAt[i]=Math.max(weightsAt[i],hair*fade);"
    assert surface.count(marker)==1 and surface.count('const forces=')==1
    surface = surface.replace('const forces=', '''const partMask=p.precise&&!side&&p.cut.kind!=='none'
    ? rootMask(p,material,w,h,cols,rows) : null;
  const forces=''').replace(marker, '''},partMask?partMask(col,row):0);
        weightsAt[i]=Math.max(weightsAt[i],hair*fade);''')
    link_marker = "weights(p,X,Y,Z,(id,s,dx,dy,dz)=>{"
    link_end = "},side);"
    assert surface.count(link_marker)==1 and surface.count(link_end)==1
    surface = surface.replace(link_marker,"const addForce=(id,s,dx,dy,dz)=>{").replace(link_end,'''};
      weights(p,X,Y,Z,addForce,side);
      if(p.precise)detailLinks(p,side,X,Y,Z,addForce);''')
    # Keep the V2.8 model and slider behavior, excluding its fixed catalogue,
    # 11:12 crop, lighting pass, donor blending, and index-based frame caches.
    return "\n".join((
        contour,
        ";(() => {\n'use strict';",
        section("const clip=", "// Original atlas pixels:"),
        section("const fullTravel=", "const profiles={};").replace(
            "return {...form,v};", "return {...form,v,load};"),
        cuts, hair,
        surface,
        section("function pose(values, link)", "// Inverse of draw's"),
        linkage, adapter,
        "})();",
    ))
