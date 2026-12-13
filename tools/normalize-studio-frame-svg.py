"""Expand the SVG features that render differently in the native Skia player."""
import copy
import sys
import xml.etree.ElementTree as ET

NS = "{http://www.w3.org/2000/svg}"
ET.register_namespace("", NS[1:-1])


def gingham_paths(pattern, paper, view_box):
    # The supplied gingham tile consists of a base and three half-tile squares.
    tile = int(pattern.attrib["width"])
    assert tile == int(pattern.attrib["height"]) and tile % 2 == 0
    colors = [layer.attrib["fill"] for layer in pattern]
    assert len(colors) == 3
    step = tile // 2
    origin_x, origin_y = int(pattern.attrib["x"]), int(pattern.attrib["y"])
    _, _, width, height = map(int, view_box.split())
    paths = [[paper.attrib["d"]], [], []]
    for row in range(-2, 2 + height // step):
        for col in range(-2, 2 + width // step):
            color = col % 2 + row % 2
            if color:
                x, y = origin_x + col * step, origin_y + row * step
                paths[color].append(f"M{x} {y}h{step}v{step}h-{step}z")

    group = ET.Element(NS + "g")
    for color, parts in zip(colors, paths):
        ET.SubElement(group, NS + "path", fill=color, d="".join(parts))
    return group


def normalize(source, destination):
    tree = ET.parse(source)
    root = tree.getroot()
    ids = {e.attrib["id"]: e for e in root.iter() if "id" in e.attrib}
    for parent in root.iter():
        for index, element in enumerate(list(parent)):
            if element.tag == NS + "use":
                replacement = copy.deepcopy(ids[element.attrib["href"][1:]])
                del replacement.attrib["id"]
                replacement.attrib.update({k: v for k, v in element.attrib.items() if k != "href"})
            elif element.get("fill") == "url(#gingham)":
                replacement = gingham_paths(ids["gingham"], element, root.attrib["viewBox"])
            else:
                continue
            parent.remove(element)
            parent.insert(index, replacement)
    tree.write(destination, encoding="utf-8")


if __name__ == "__main__":
    normalize(*sys.argv[1:])
