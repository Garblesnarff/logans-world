"""Where everything is. Metres. The origin is the middle of the doorstep, on the ground. +Z is out of the door, the hut goes back to z -8. +X is right for somebody who looks at the hut."""
ROOF = [(5.05, .40), (3.95, 1.2), (2.7, 2.8), (1.3, 5.0), (.05, 7.1)]   # the outer line, from the eaves to the ridge
LINING = [(3.95, 0), (3.42, 1.2), (2.3, 2.75), (1.05, 4.75), (0, 6.5)]  # the inner line
BACK = -7.6                    # the inner face of the back wall
CUT = 1.3                      # when the roof is off, the sides stop here
FRONT_CUT = .45                # and the front here
DOOR = dict(x=0, z=0, width=2.2, height=2.2, stop=.42)
WALK = [[-3.3, -.35], [3.3, -.35], [3.3, -7.3], [-3.3, -7.3]]
BEDS = [dict(x=-2.72, z=-5.55, hero=1), dict(x=2.72, z=-5.55, hero=2)]  # 1.2 wide, 2.2 long, the heads at the back wall
HEARTH = dict(x=0, z=-7.0, width=2.5, depth=1.2)
HEAL = [dict(x=-.62, z=-4.9), dict(x=.62, z=-4.9)]
NUBBY = [dict(x=2.28, z=-2.75, yaw=2.75), dict(x=2.92, z=-2.35, yaw=2.75)]
BASKET = dict(x=2.6, z=-2.55, radius=.86)
TABLE = dict(x=-2.65, z=-2.5, radius=.62)
SOCKETS = {
    "wood-pile": dict(x=-4.55, y=.16, z=2.3, yaw=.5, size=[2.0, 1.2, .8], note="outside, left of the door. Space for 12 logs of 0.8 m"),
    "trade": dict(x=4.5, y=.86, z=2.2, yaw=-.5, size=[1.7, .6, .8], note="outside, right of the door. The top of an empty counter"),
    "golden-pickaxe": dict(x=0, y=2.02, z=-6.93, yaw=0, size=[1.5, .8, .2], note="on two pegs over the fire. The handle lies along X"),
}
YARD = dict(x=0, z=-2.4, radius=9.6)
GATE = dict(x=0, z=7.0, width=4.0)
LAMPS = [(-1.62, 2.02, .12), (1.62, 2.02, .12)]                     # beside the door
POSTS = [(-2.3, 6.5), (2.3, 6.5)]                                   # lanterns at the gate
CHIMNEY = (0, 9.25, -7.42)


def boxes():
    """Things that stop a hero: middle, half size, turn."""
    out = [dict(id="bed-1", x=BEDS[0]["x"], z=BEDS[0]["z"], w=1.2, d=2.3, yaw=0), dict(id="bed-2", x=BEDS[1]["x"], z=BEDS[1]["z"], w=1.2, d=2.3, yaw=0),
           dict(id="hearth", x=0, z=-6.95, w=2.5, d=1.3, yaw=0),
           dict(id="basket", x=BASKET["x"], z=BASKET["z"], r=BASKET["radius"]), dict(id="table", x=TABLE["x"], z=TABLE["z"], r=TABLE["radius"]),
           dict(id="wood-pile", x=-4.55, z=2.3, w=2.2, d=.9, yaw=.5), dict(id="trade", x=4.5, z=2.2, w=1.9, d=.9, yaw=-.5)]
    return out
