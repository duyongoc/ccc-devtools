'use strict';

module.exports = {
  'get-current-scene-info'(event) {
    const scene = cc.director.getScene();
    const isPrefabMode = typeof _Scene !== 'undefined' && !!_Scene.isPrefabEditMode;
    let prefabUuid = null;
    if (isPrefabMode) {
      if (typeof _Scene.currentPrefabUuid === 'string' && _Scene.currentPrefabUuid) {
        prefabUuid = _Scene.currentPrefabUuid;
      } else if (scene && scene.children && scene.children[0] && scene.children[0]._prefab) {
        const asset = scene.children[0]._prefab.asset;
        prefabUuid = asset ? asset._uuid : null;
      }
    }
    const dirty =
      typeof _Scene !== 'undefined' && _Scene.Undo && typeof _Scene.Undo.dirty === 'function'
        ? !!_Scene.Undo.dirty()
        : false;
    const info = scene
      ? { uuid: scene.uuid, name: scene.name, isPrefabMode, prefabUuid, dirty }
      : { uuid: null, name: null, isPrefabMode: false, prefabUuid: null, dirty: false };
    if (event.reply) {
      event.reply(null, info);
    }
  },
  'clear-dirty'(event) {
    try {
      if (typeof _Scene !== 'undefined' && _Scene.Undo && typeof _Scene.Undo.save === 'function') {
        _Scene.Undo.save();
      }
    } catch {}
    if (event.reply) {
      event.reply(null, true);
    }
  },
};
