// Drawing reference from user-provided Burrow-Pixel-Gallery (5).html, 2026-12-11.
  const floorCourses = [0,5,11,18,26,35,45,56,68,84];
  const openWoodCourses = [0,8,17,26,36,47,58,70,84];
  const themeFloors = {
    ruby: {
      // A straight tile grid with alternating pairs of warm oak tones.
      width:22, pattern:[[0,0,1,1],[1,1,0,0]], seams:["#bd8051","#b37a4d"], grain:"#794627", colors:[
        ["#c58a58","#b58053"],["#b87c4c","#ac7449"],["#ac7044","#9f6841"],
      ],
    },
    forest: {
      // Half-board laps are repeated at every other course.
      width:34, stagger:[0,17], pattern:[[0,1],[1,0]], courses:openWoodCourses, seams:["#966f48","#906645"], grain:"#64462f", colors:[
        ["#b4875e","#a77d56"],["#a77b53","#9a714d"],["#9b7049","#8f6542"],
      ],
    },
    midnight: {
      width:18, checker:true, seams:["#8d86a1","#4f4b68"], grain:"#37354f", colors:[
        ["#aaa2bb","#655f82","#a69bb5","#6d6889"],["#9991ac","#57516f","#9189a3","#605777"],["#89819d","#504861","#847a98","#564e6c"],
      ],
    },
    peach: {
      // Flat glazed tiles in alternating peach and blush, with one shared grout color.
      width:18, pattern:[[0,1],[1,0]], finish:"flat-tile",
      seams:["#b77c70","#b77c70"], colors:[["#dfa489","#efbea6"]],
    },
    coast: {
      // Long limed-oak planks with three fixed lap positions and end-grain joints.
      width:54, stagger:[0,18,36], pattern:[[0,1,2],[1,2,0],[2,0,1]], finish:"limed-oak",
      courses:openWoodCourses,
      seams:["#ad957a","#a58c72"], grain:"#a18b70",
      bevel:["#efdec4","#a9947c"], accent:"#e8d5bc", accentShade:"#bea68a",
      colors:[
        ["#dfcdb4","#d5c1a6","#dcc8ac"],["#d6c1a6","#cbb399","#d3ba9e"],["#ccb398","#c2a88e","#c8ad91"],
      ],
    },
  };
  function paintOakFinish(surface,x,y,width,row,courseY,rowHeight,column) {
    const [lightEdge,shadeEdge] = surface.bevel;
    floorContext.fillStyle = surface.grain;
    floorContext.fillRect(x,y,1,1);
    if (courseY===1 || courseY===rowHeight-1) {
      floorContext.fillStyle = courseY===1 ? lightEdge : shadeEdge;
      floorContext.fillRect(x+1,y,width-1,1);
    }
    if (rowHeight<7) return;

    const variant = ((column+row)%3+3)%3;
    const grainY = Math.floor(rowHeight/2)-1;
    if (courseY===grainY) {
      floorContext.fillStyle = surface.accent;
      floorContext.fillRect(x+6+variant*3,y,15+variant*2,1);
    } else if (courseY===grainY+2) {
      floorContext.fillStyle = surface.accentShade;
      floorContext.fillRect(x+24-variant*3,y,17-variant*2,1);
    }
  }

  function paintFloor() {
    const left = scroller.scrollLeft/currentScale;
    // Draw a world-aligned window, with spare pixels on both sides of the viewport.
    const origin = Math.max(0,Math.floor((left-40)/48)*24);
    if (floorWindow === origin && paintedFloorTheme === currentTheme) return;
    floorWindow = origin;
    paintedFloorTheme = currentTheme;
    floor.style.transform = "translateX(" + origin*2 + "px)";
    const surface = themeFloors[currentTheme];
    const courses = surface.courses || floorCourses;
    for (let row=0; row<courses.length-1; row++) {
      const palette = surface.colors[Math.floor(row*3/(courses.length-1))] || surface.colors[0];
      const rowStart = courses[row];
      const rowHeight = courses[row+1]-rowStart;
      const width = surface.width;
      const pattern = surface.pattern?.[row%surface.pattern.length];
      const shift = surface.stagger?.[row%surface.stagger.length] || 0;
      for (let y=rowStart; y<courses[row+1]; y++) {
        // All seams share world coordinates. The course heights still give depth.
        const offset = shift;
        const first = Math.floor((origin-offset)/width);
        const last = Math.ceil((origin+floor.width-offset)/width);
        for (let column=first; column<last; column++) {
          const x = column*width+offset-origin;
          const shade = surface.checker ? ((column+row)%2+2)%2 + (Math.abs(column)%3===0 ? 2 : 0)
            : pattern[((column%pattern.length)+pattern.length)%pattern.length];
          floorContext.fillStyle = y===rowStart ? surface.seams[shade%2] : palette[shade];
          floorContext.fillRect(x,y,width,1);
          const courseY = y-rowStart;
          if (!courseY) continue;
          if (surface.finish === "flat-tile") {
            floorContext.fillStyle = surface.seams[0];
            floorContext.fillRect(x,y,1,1);
          } else if (surface.finish === "limed-oak") {
            paintOakFinish(surface,x,y,width,row,courseY,rowHeight,column);
          } else if (row>1) {
            floorContext.fillStyle = surface.grain;
            floorContext.globalAlpha = .17;
            floorContext.fillRect(x,y,1,1);
            floorContext.globalAlpha = 1;
          }
        }
      }
    }
  }
