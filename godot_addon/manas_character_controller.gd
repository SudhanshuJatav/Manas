extends Node3D
class_name ManasCharacterController
## Drop-in Godot 4 controller for Manas exported characters (.glb).
## Automatically binds shared AnimationLibraries, configures SpringBoneSimulator3D
## on Drape/Braid spring chains (Godot 4.4+), and exposes runtime BlendShape sliders.

@export var animation_library: AnimationLibrary
@export var default_animation: StringName = &"Idle"
@export var enable_spring_physics: bool = true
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

	play_clip(default_animation)


func play_clip(clip_name: StringName, blend_sec: float = 0.2) -> void:
	if anim_player == null:
		return
	if anim_player.has_animation(clip_name):
		anim_player.play(clip_name, blend_sec)
	elif anim_player.has_animation("manas/" + String(clip_name)):
		anim_player.play("manas/" + String(clip_name), blend_sec)


func _set_blend_shape(shape_name: String, weight: float) -> void:
	for mi in meshes:
		if mi.mesh == null:
			continue
		var idx := mi.find_blend_shape_by_name(shape_name)
		if idx >= 0:
			mi.set_blend_shape_value(idx, weight)


func _setup_spring_bones() -> void:
	# Automatically wire Godot 4.4+ SpringBoneSimulator3D to Drape_Spring_01 / Braid_Spring_01 chains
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
