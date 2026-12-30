extends Node3D
class_name ManasCharacterController
## Drop-in Godot 4 controller for Manas v3 exported characters (.glb).
## Automatically binds shared AnimationLibraries, configures SpringBoneSimulator3D
## on Drape/Braid spring chains (Godot 4.4+), exposes runtime BlendShape sliders,
## and wires Rigify-style IK helper bones (IK_Hand_L/R, Pole_Elbow_L/R, IK_Foot_L/R, Pole_Knee_L/R)
## to Godot 4 SkeletonIK3D / TwoBoneIK3D chains!

@export var animation_library: AnimationLibrary
@export var default_animation: StringName = &"Idle"
@export var enable_spring_physics: bool = true
@export var enable_rigify_ik_helpers: bool = false
@export_range(0.0, 1.0) var smile_weight: float = 0.0:
	set(value):
		smile_weight = value
		_set_blend_shape("Smile", value)
@export_range(0.0, 1.0) var heavier_weight: float = 0.0:
	set(value):
		heavier_weight = value
		_set_blend_shape("Heavier", value)

var skeleton: Skeleton3D
var anim_player: AnimationPlayer
var meshes: Array[MeshInstance3D] = []
var ik_targets: Dictionary = {}  # "IK_Hand_L" -> Marker3D
var ik_solvers: Dictionary = {}  # "LeftArm" -> SkeletonIK3D


func _ready() -> void:
	skeleton = _find_node_by_type(self, "Skeleton3D") as Skeleton3D
	anim_player = _find_node_by_type(self, "AnimationPlayer") as AnimationPlayer
	_collect_meshes(self)

	if anim_player == null:
		anim_player = AnimationPlayer.new()
		anim_player.name = "AnimationPlayer"
		add_child(anim_player)

	if animation_library != null:
		if anim_player.has_animation_library("manas"):
			anim_player.remove_animation_library("manas")
		anim_player.add_animation_library("manas", animation_library)

	if enable_spring_physics and skeleton != null:
		_setup_spring_bones()

	if skeleton != null:
		_setup_rigify_ik_helpers(enable_rigify_ik_helpers)

	play_clip(default_animation)


func play_clip(clip_name: StringName, blend_sec: float = 0.2) -> void:
	if anim_player == null:
		return
	if anim_player.has_animation(clip_name):
		anim_player.play(clip_name, blend_sec)
	elif anim_player.has_animation("manas/" + String(clip_name)):
		anim_player.play("manas/" + String(clip_name), blend_sec)


func set_ik_target_position(handle_name: String, world_pos: Vector3) -> void:
	## Move a Rigify-style IK target (e.g. "IK_Hand_L", "IK_Foot_R") in world space!
	if ik_targets.has(handle_name):
		var marker: Marker3D = ik_targets[handle_name]
		marker.global_position = world_pos


func set_limb_ik_enabled(limb_name: String, active: bool) -> void:
	## Toggle IK on "LeftArm", "RightArm", "LeftLeg", or "RightLeg" at runtime!
	if not ik_solvers.has(limb_name):
		return
	var ik: SkeletonIK3D = ik_solvers[limb_name]
	if active:
		ik.start()
	else:
		ik.stop()


func set_hand_grip(side: String, curl: float) -> void:
	## Open (-0.25) to tight closed fist (1.0) procedural finger grip for "Left" or "Right" palm!
	if skeleton == null:
		return
	var s := "Left" if side.to_lower().begins_with("l") else "Right"
	var sign := -1.0 if s == "Left" else 1.0
	var fingers := ["Index", "Middle", "Ring", "Little"]
	var segs := ["Proximal", "Intermediate", "Distal"]
	for f in fingers:
		for seg in segs:
			var idx := skeleton.find_bone(s + f + seg)
			if idx >= 0:
				var deg := clampf(curl, -0.25, 1.0) * (72.0 if seg == "Intermediate" else 58.0)
				skeleton.set_bone_pose_rotation(idx, Quaternion.from_euler(Vector3(0.0, 0.0, deg_to_rad(deg * sign))))
	for seg in ["Metacarpal", "Proximal", "Distal"]:
		var tidx := skeleton.find_bone(s + "Thumb" + seg)
		if tidx >= 0:
			var tdeg := clampf(curl, -0.25, 1.0) * 42.0
			skeleton.set_bone_pose_rotation(tidx, Quaternion.from_euler(Vector3(deg_to_rad(tdeg * 0.6), deg_to_rad(tdeg * sign), 0.0)))


func attach_prop(socket_name: String, prop_node: Node3D) -> BoneAttachment3D:
	## Attach any prop (chai glass, kettle, bag, hat) to Socket_Hand_R, Socket_Hand_L, Socket_Head, or Socket_Back!
	if skeleton == null or skeleton.find_bone(socket_name) < 0:
		push_warning("ManasCharacterController: socket bone not found: " + socket_name)
		return null
	var attach := BoneAttachment3D.new()
	attach.name = "Attach_" + socket_name
	attach.bone_name = socket_name
	skeleton.add_child(attach)
	attach.add_child(prop_node)
	return attach


func set_expression(expression_name: String, weight: float) -> void:
	## Drive Manas facial BlendShapes: "Smile", "Frown", "Mouth_Open", "Mouth_Oh", "Angry_Brows", "Blink"
	_set_blend_shape(expression_name, clampf(weight, 0.0, 1.0))


func _setup_rigify_ik_helpers(start_immediately: bool) -> void:
	## Creates editable Marker3D targets positioned at Manas's Rigify-style IK helper bones
	## and wires Godot 4 SkeletonIK3D chains for both arms and both legs!
	var ik_root := Node3D.new()
	ik_root.name = "ManasIKControls"
	skeleton.add_child(ik_root)

	var helper_names := [
		"CTRL_COG", "IK_Hand_L", "IK_Hand_R", "Pole_Elbow_L", "Pole_Elbow_R",
		"IK_Foot_L", "IK_Foot_R", "Pole_Knee_L", "Pole_Knee_R"
	]
	for hname in helper_names:
		var bidx := skeleton.find_bone(hname)
		if bidx >= 0:
			var m := Marker3D.new()
			m.name = hname + "_Target"
			m.transform = skeleton.get_bone_global_rest(bidx)
			ik_root.add_child(m)
			ik_targets[hname] = m

	var chains := [
		{"key": "LeftArm", "root": ["LeftUpperArm", "upperarm_l", "mixamorig:LeftArm"], "tip": ["LeftHand", "hand_l", "mixamorig:LeftHand"], "target": "IK_Hand_L", "pole": "Pole_Elbow_L"},
		{"key": "RightArm", "root": ["RightUpperArm", "upperarm_r", "mixamorig:RightArm"], "tip": ["RightHand", "hand_r", "mixamorig:RightHand"], "target": "IK_Hand_R", "pole": "Pole_Elbow_R"},
		{"key": "LeftLeg", "root": ["LeftUpperLeg", "thigh_l", "mixamorig:LeftUpLeg"], "tip": ["LeftFoot", "foot_l", "mixamorig:LeftFoot"], "target": "IK_Foot_L", "pole": "Pole_Knee_L"},
		{"key": "RightLeg", "root": ["RightUpperLeg", "thigh_r", "mixamorig:RightUpLeg"], "tip": ["RightFoot", "foot_r", "mixamorig:RightFoot"], "target": "IK_Foot_R", "pole": "Pole_Knee_R"},
	]
	for c in chains:
		var root_b := _find_first_bone(c["root"])
		var tip_b := _find_first_bone(c["tip"])
		if root_b == "" or tip_b == "" or not ik_targets.has(c["target"]):
			continue
		var ik := SkeletonIK3D.new()
		ik.name = "IK_" + c["key"]
		ik.root_bone = root_b
		ik.tip_bone = tip_b
		ik.use_magnet = ik_targets.has(c["pole"])
		if ik_targets.has(c["pole"]):
			ik.magnet = (ik_targets[c["pole"]] as Marker3D).position
		skeleton.add_child(ik)
		ik.target_node = ik.get_path_to(ik_targets[c["target"]])
		ik_solvers[c["key"]] = ik
		if start_immediately:
			ik.start()


func _find_first_bone(candidates: Array) -> String:
	for cname in candidates:
		if skeleton.find_bone(String(cname)) >= 0:
			return String(cname)
	return ""


func _set_blend_shape(shape_name: String, weight: float) -> void:
	for mi in meshes:
		if mi.mesh == null:
			continue
		var idx := mi.find_blend_shape_by_name(shape_name)
		if idx >= 0:
			mi.set_blend_shape_value(idx, weight)


func _setup_spring_bones() -> void:
	if not ClassDB.class_exists(&"SpringBoneSimulator3D"):
		return
	var chains := ["Drape_Spring_01", "Braid_Spring_01"]
	var found_roots: Array[String] = []
	for root_name in chains:
		if skeleton.find_bone(root_name) >= 0:
			found_roots.append(root_name)
	if found_roots.is_empty():
		return

	var sim := ClassDB.instantiate(&"SpringBoneSimulator3D")
	sim.name = "ManasSpringPhysics"
	skeleton.add_child(sim)
	for i in range(found_roots.size()):
		sim.setting_count = i + 1
		sim.set_root_bone_name(i, found_roots[i])
		var end_name := found_roots[i].replace("_01", "_03")
		if skeleton.find_bone(end_name) >= 0:
			sim.set_end_bone_name(i, end_name)
		sim.set_stiffness(i, 0.35)
		sim.set_drag(i, 0.45)
		sim.set_gravity(i, 0.4)


func _collect_meshes(node: Node) -> void:
	if node is MeshInstance3D:
		meshes.append(node)
	for child in node.get_children():
		_collect_meshes(child)


func _find_node_by_type(node: Node, type_name: String) -> Node:
	if node.get_class() == type_name:
		return node
	for child in node.get_children():
		var found := _find_node_by_type(child, type_name)
		if found != null:
			return found
	return null
