
$(function() {
    var canvas = $('#canvas')[0];
	var context = canvas.getContext('2d');

	// ================= ENGINE v2: HiDPI RENDER BUFFER =================
	// All game drawing happens on a 2x offscreen "world" buffer in the classic
	// 640x535 logical coordinate space, then gets scaled to the display
	// canvas's device-pixel size. Pixel-art sprites stay crisp (nearest
	// neighbour at 2x), canvas-drawn text becomes smooth on high-DPI screens,
	// and fullscreen scales cleanly at any size.
	var LOGIC_W = canvas.width, LOGIC_H = canvas.height;
	var gameScale = 2;
	var worldCanvas = document.createElement('canvas');
	worldCanvas.width = LOGIC_W * gameScale;
	worldCanvas.height = LOGIC_H * gameScale;
	var displayCtx = context;
	var worldCtx = worldCanvas.getContext('2d');
	worldCtx.imageSmoothingEnabled = false;
	context = worldCtx;   // every existing draw call now lands on the hi-res buffer

	function fitDisplayCanvas(){
		try {
			var dpr = Math.min(window.devicePixelRatio || 1, 2);
			var w = canvas.clientWidth || LOGIC_W;
			var h = canvas.clientHeight || LOGIC_H;
			var bw = Math.max(LOGIC_W, Math.round(w * dpr));
			var bh = Math.max(LOGIC_H, Math.round(h * dpr));
			if (canvas.width !== bw || canvas.height !== bh){ canvas.width = bw; canvas.height = bh; }
			displayCtx.setTransform(1,0,0,1,0,0);
			displayCtx.imageSmoothingEnabled = true;
		} catch(e){}
	}
	function presentFrame(){
		displayCtx.setTransform(1,0,0,1,0,0);
		displayCtx.imageSmoothingEnabled = true;
		displayCtx.clearRect(0,0,canvas.width,canvas.height);
		displayCtx.drawImage(worldCanvas, 0, 0, canvas.width, canvas.height);
	}
	window.addEventListener('resize', fitDisplayCanvas);
	if (document.addEventListener){ document.addEventListener('fullscreenchange', fitDisplayCanvas); }

	// ================= ENGINE v3: DETERMINISM + SETTINGS =================
	// Engine v3: localStorage fallback - some engines (private mode, file:// in
// some sandboxes) refuse storage; keep progress/settings/replays working anyway.
(function(){
    try { var t = '__osd_probe__'; window.localStorage.setItem(t, '1'); window.localStorage.removeItem(t); }
    catch(e){
        var mem = {};
        var shim = {
            getItem: function(k){ return (k in mem) ? mem[k] : null; },
            setItem: function(k, v){ mem[k] = String(v); },
            removeItem: function(k){ delete mem[k]; },
            clear: function(){ mem = {}; },
            key: function(i){ return Object.keys(mem)[i] || null; },
            get length(){ return Object.keys(mem).length; }
        };
        try { Object.defineProperty(window, 'localStorage', { value: shim, writable: true, configurable: true }); }
        catch(e2){ /* storage simply unavailable; callers already guard with try/catch */ }
    }
})();
// Seedable PRNG replaces Math.random so a battle is fully deterministic:
	// same seed + same click stream = same battle. This is what makes replays
	// work. rngState is the single source of truth; rngStateSeed() exposes it.
	var rngState = ((Date.now() * 2654435761) ^ 0x9e3779b9) >>> 0;
	var rng = function(){
		rngState = (rngState + 0x6D2B79F5) | 0;
		var t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	Math.random = rng;
	function localRngFrom(seed){
		var s = seed >>> 0;
		return function(){
			s = (s + 0x6D2B79F5) | 0;
			var t = Math.imul(s ^ (s >>> 15), 1 | s);
			t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	}
	// stable per-mission seed (FNV-1a) so operation layouts are reproducible
	function specSeed(id){
		var h = 2166136261;
		for (var i=0; i<id.length; i++){ h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
		return h >>> 0;
	}

	// presentation settings (persisted in localStorage)
	var gameSettings = {scale:'auto', ambient:true, water:true, shadows:true, fx:'high', contrast:false};
	(function(){
		try {
			var s = JSON.parse(localStorage.getItem('osdSettings') || 'null');
			if (s && typeof s == 'object'){
				for (var k in gameSettings){ if (s[k] !== undefined) gameSettings[k] = s[k]; }
			}
		} catch(e){}
	})();
	var fxMulOf = function(f){ return f=='low' ? 0.4 : f=='med' ? 0.7 : 1; };
	var fxCap = function(base){ return Math.max(4, Math.round(base * (game.fxMul || 1))); };
	function applySettings(){
		game.fxMul = fxMulOf(gameSettings.fx);
		var scale = gameSettings.scale=='1' ? 1 : gameSettings.scale=='2' ? 2 : Math.min(window.devicePixelRatio || 1, 2);
		if (scale != gameScale){
			gameScale = scale;
			worldCanvas.width = LOGIC_W * gameScale;
			worldCanvas.height = LOGIC_H * gameScale;
			worldCtx.imageSmoothingEnabled = false;
		}
		game.shadowSprite = gameSettings.shadows ? game.shadowSpriteBase : null;
		fitDisplayCanvas();
	}
	// procedural sidebar icon for the VTOL gunship (no sampled asset available)
	function makeVtolIcon(){
		var c = document.createElement('canvas');
		c.width = 64; c.height = 48;
		var g = c.getContext('2d');
		g.fillStyle = '#1a2416'; g.fillRect(0,0,64,48);
		g.strokeStyle = '#3d4a38'; g.strokeRect(1,1,62,46);
		g.fillStyle = '#8a9a7a';
		g.fillRect(22,18,20,12);            // fuselage
		g.fillRect(14,22,36,5);             // rotor mast
		g.fillStyle = '#c8d4b8';
		g.fillRect(28,14,8,20);             // rotor blade
		g.fillStyle = '#5a6a4a';
		g.fillRect(18,34,10,4); g.fillRect(36,34,10,4); // skids
		g.fillStyle = '#e8c060';
		g.font = '9px Arial'; g.fillText('VTOL', 24, 44);
		return c;
	}
	

	var mouse = {
	    x:0,
	    y:0,
	    gridX:0,
	    gridY:0,
	    gameX:0,
	    gameY:0,
	    insideCanvas:false,
	    panDirection:"",
	    panningThreshold:48,
        panningVelocity:24,
	    handlePanning: function(){
            if (!game.currentLevel || !game.currentLevel.mapImage){ return; }
            var panDirection = "";
            if(mouse.insideCanvas){
                if(mouse.y <= game.viewportTop+mouse.panningThreshold &&  mouse.y >= game.viewportTop) {
        			game.viewportDeltaY = -mouse.panningVelocity;
        			panDirection += "_top";
        		} else if (mouse.y >= game.viewportTop+game.viewportHeight-mouse.panningThreshold && mouse.y <= game.viewportTop+game.viewportHeight){
        			game.viewportDeltaY = mouse.panningVelocity;
        			panDirection += "_bottom";
        		} else {
        			game.viewportDeltaY = 0;
        			panDirection += "";
        		}   

                if(mouse.x < mouse.panningThreshold && mouse.y >= game.viewportTop && mouse.y <= game.viewportTop+game.viewportHeight) {
        			game.viewportDeltaX = -mouse.panningVelocity;
        			panDirection += "_left";
        		} else if (mouse.x > game.screenWidth-mouse.panningThreshold && mouse.y >= game.viewportTop && mouse.y <= game.viewportTop+game.viewportHeight){
        			game.viewportDeltaX = mouse.panningVelocity;
        			panDirection += "_right";
        		} else {
        			game.viewportDeltaX = 0;
        			panDirection += "";
    		    }
		    }

			// camera easing: pan speed ramps up instead of jumping
			// (ramp advances once per logic tick so pan speed is refresh-rate independent)
			if (panDirection != "" && game.step){
				mouse.panRamp = Math.min(1, (mouse.panRamp||0) + 0.07);
			} else if (panDirection == ""){
				mouse.panRamp = 0;
			}
    		var panEase = 0.25 + 0.75*(mouse.panRamp||0);
    		game.viewportDeltaX = Math.round(game.viewportDeltaX * panEase);
    		game.viewportDeltaY = Math.round(game.viewportDeltaY * panEase);
    		if ((game.viewportX+game.viewportDeltaX < 0)
    		    || (game.viewportX+game.viewportDeltaX +game.screenWidth+(sidebar.visible?-sidebar.width:0)> game.currentLevel.mapImage.width)){
    			game.viewportDeltaX = 0;
    			//console.log (game.viewportX+game.viewportDeltaX +game.screenWidth+(sidebar.visible?-sidebar.width:0));
    			//console.log (game.currentLevel.mapImage.width);
    		} 
    		
    		if (!sidebar.visible && (game.viewportX+game.screenWidth>game.currentLevel.mapImage.width)){
    		    game.viewportX=game.currentLevel.mapImage.width-game.screenWidth;
    		    game.viewportDeltaX = 0;
    		}

    		if ((game.viewportY + game.viewportDeltaY< 0)
    		    || (game.viewportY+game.viewportDeltaY +game.viewportHeight> game.currentLevel.mapImage.height)){
    			game.viewportDeltaY = 0;
    		} 		 	

    		if (panDirection != ""){
    		    if(game.viewportDeltaX == 0 && game.viewportDeltaY == 0){
    		        panDirection = "no_pan"+panDirection; 
    		    } else {
    		        panDirection = "pan"+panDirection;
    		    }
    		}	
			mouse.panDirection = panDirection;   	
			if (game.step){
			    game.viewportX += game.viewportDeltaX;
			    game.viewportY += game.viewportDeltaY;
			}
			mouse.gameX = mouse.x + game.viewportX-game.viewportLeft;
			mouse.gameY = mouse.y + game.viewportY-game.viewportTop;
			
			game.viewportAdjustX = game.viewportLeft - game.viewportX;
			game.viewportAdjustY = game.viewportTop - game.viewportY;
			if (game.step && game.shakeT > 0){
			    game.shakeT--;
			    game.viewportAdjustX += (Math.random()-0.5)*game.shakeAmp;
			    game.viewportAdjustY += (Math.random()-0.5)*game.shakeAmp;
			}
			
        },
	    cursorLoop:0,
    drawCursor:function(){
        if (!this.insideCanvas){
            return;
        }
        if (game.step) this.cursorLoop++;
        if(this.cursorLoop >= this.cursor.cursorSpeed * this.cursor.count){
            this.cursorLoop = 0;
        }
            //alert(mouse.spriteImage)
            // If drag selecting, draw a white selection rectangle
    	    if(this.dragSelect){    
    	        var x = Math.min(this.gameX,this.dragX);
    	        var y = Math.min(this.gameY,this.dragY);
    	        var width = Math.abs(this.gameX-this.dragX)
    	        var height = Math.abs(this.gameY-this.dragY)
    	        context.strokeStyle = 'white';
			    context.strokeRect(x+game.viewportAdjustX,y+game.viewportAdjustY, width, height);
    	    }
    	    
            //var image = this.cursor.images[Math.floor(this.cursorLoop/this.cursor.cursorSpeed)];
            var imageNumber = this.cursor.spriteOffset+Math.floor(this.cursorLoop/this.cursor.cursorSpeed);
            context.drawImage(this.spriteImage,30*(imageNumber),0,30,24,this.x-this.cursor.x,this.y-this.cursor.y,30,24);
	    },
	    checkOverObject:function(){
	        this.overObject = null;
            for (var i = game.overlay.length - 1; i >= 0; i--){
    	        var overlay = game.overlay[i];
    	        
    	        if (overlay.name == 'tiberium' && this.gridX==overlay.x && this.gridY == overlay.y){
    	            //
    	            //console.log(overlay.name + ' ' +overlay.x + ' ' +overlay.y + ' '+this.gridX + ' '+this.gridY )
    	            this.overObject = overlay;
    	            //alert('overlay')
    	        }
    	    };
    	    for (var i = game.buildings.length - 1; i >= 0; i--){
    	        if(game.buildings[i].underPoint(this.gameX,this.gameY)){
    	            this.overObject = game.buildings[i];
    	            break;
    	        }
    	    };
    	    
    	    for (var i = game.turrets.length - 1; i >= 0; i--){
    	        if(game.turrets[i].underPoint(this.gameX,this.gameY)){
    	            this.overObject = game.turrets[i];
    	            break;
    	        }
    	    };
    	    
    	    for (var i = game.units.length - 1; i >= 0; i--){
    	        if(game.units[i].underPoint && game.units[i].underPoint(this.gameX,this.gameY)){
    	            this.overObject = game.units[i];
    	            break;
    	        }
    	    };
    	    
    	    
    	    return this.overObject;
	    },
	    draw:function(){
        this.cursor = this.cursors['default'];
        var selectedObject = this.checkOverObject();
        if(this.y < game.viewportTop || this.y>game.viewportTop + game.viewportHeight){
            // default cursor if too much to the top
        } else if (sidebar.deployMode){
        	    var buildingType = buildings.types[sidebar.deployBuilding]||turrets.types[sidebar.deployBuilding];
        	    var grid = $.extend([],buildingType.gridShape);
        	    grid.push(grid[grid.length-1]);
        	    //grid.push(grid[1]);
        	    for (var y=0; y < grid.length; y++) {
        	       for (var x=0; x < grid[y].length; x++) {
        	           if(grid[y][x] == 1){
        	               if (mouse.gridY+y<0||mouse.gridY+y>=game.buildingObstructionGrid.length||mouse.gridX+x<0||mouse.gridX+x>= game.buildingObstructionGrid[mouse.gridY+y].length|| game.buildingObstructionGrid[mouse.gridY+y][mouse.gridX+x] == 1){
        	               //if (game.buildingObstructionGrid[mouse.gridY+y][mouse.gridX+x] == 1){
        	                   game.highlightGrid(mouse.gridX+x,mouse.gridY+y,1,1,sidebar.placementRedImage);
        	                } else {
        	                    game.highlightGrid(mouse.gridX+x,mouse.gridY+y,1,1,sidebar.placementWhiteImage);
        	                }
                        }
        	       }
        	    }
        	} else if (sidebar.repairMode){
	            if(selectedObject && selectedObject.team == game.currentLevel.team 
	                && (selectedObject.type=='building'||selectedObject.type=='turret') && (selectedObject.health < selectedObject.hitPoints)){
	                    this.cursor = this.cursors['repair'];
	                } else {
	                    this.cursor = this.cursors['no_repair'];
	                }
	        } else if (sidebar.sellMode){
	            if(selectedObject && selectedObject.team == game.currentLevel.team 
	                && (selectedObject.type=='building'||selectedObject.type=='turret')){
	                    this.cursor = this.cursors['sell'];
	                } else {
	                    this.cursor = this.cursors['no_sell'];
	                }
	        } else if (sidebar.visible && mouse.x>sidebar.left){
	            //over a button
	            var hovButton = sidebar.hoveredButton();
                if (hovButton){
                    var tooltipName = hovButton.type;
                    switch(hovButton.type){
                        case 'infantry': tooltipName = infantry.types[hovButton.name].label;break;
                        case 'building': tooltipName = buildings.types[hovButton.name].label;break;
                        case 'turret': tooltipName = turrets.types[hovButton.name].label;break;
                        case 'vehicle': tooltipName = vehicles.types[hovButton.name].label;break;
                        
                    }
                    var tooltipCost = "$"+hovButton.cost;
                    //context.fillRect()
                    
                    context.fillStyle = 'black';
                    context.fillRect(Math.round(this.x),Math.round(this.y+16),tooltipName.length*5.5+8,32);
                    context.strokeStyle = 'darkgreen';
                    context.strokeRect(Math.round(this.x),Math.round(this.y+16),tooltipName.length*5.5+8,32);
                    context.fillStyle = 'darkgreen';
                    
            	    context.font = '12px "Command and Conquer"';
                    context.fillText(tooltipName,Math.round(this.x+4),Math.round(this.y+30));
                    context.fillText(tooltipCost,Math.round(this.x+4),Math.round(this.y+44));
                }	            
	        } else if(this.dragSelect){
	            this.cursor = this.cursors['default'];
	        } else if(selectedObject && !this.isOverFog){
	            if(selectedObject.team && selectedObject.team != game.currentLevel.team  && game.selectedAttackers.length>0){
	                this.cursor = this.cursors['attack'];
	            } else if (game.selectedUnits.length == 1 && game.selectedUnits[0].name== 'harvester' 
	                    && game.selectedUnits[0].team == game.currentLevel.team
	                    && (selectedObject.name == 'tiberium'||selectedObject.name=='refinery')) {
	            //My team's harvester is selected alone
	                if (selectedObject.name == 'tiberium') {
	                    this.cursor = this.cursors['attack']; // Harvester attacks tiberium 
	                }
	                if (selectedObject.name == 'refinery' && selectedObject.team == game.currentLevel.team){
	                    this.cursor = this.cursors['load_vehicle']; // Harvester enters my refinery
	                }
	            } else if(game.selectedUnits.length==1 && selectedObject.selected && selectedObject.team == game.currentLevel.team){
	                if(selectedObject.name=='mcv'){
	                    this.cursor = this.cursors['build_command'];
	                } 
	            } else if(!selectedObject.selected && selectedObject.name != 'tiberium'){
	                this.cursor = this.cursors['select'];
	            } else if(selectedObject.name == 'tiberium'){
	                if(game.obstructionGrid[mouse.gridY] && game.obstructionGrid[mouse.gridY][mouse.gridX] == 1){
    	                this.cursor = this.cursors['no_move'];
    	            } else {
    	               this.cursor = this.cursors['move'];
    	            }
	                
	            }
	        } else if (this.panDirection && this.panDirection != ""){
        	    this.cursor = this.cursors[this.panDirection];
        	}
            else if(game.selectedUnits.length>0){           
	            if(game.obstructionGrid[mouse.gridY] && game.obstructionGrid[mouse.gridY][mouse.gridX] == 1 && !this.isOverFog) {
	                this.cursor = this.cursors['no_move'];
	            } else {
	               this.cursor = this.cursors['move'];
	            }
	            
	        } 

    	    

    	    if(this.insideCanvas){
    	        this.drawCursor();
    	    }
    	    
	        
	    },
    click: function(ev,rightClick){
        // Engine v3: replay recorder — raw input stream (tick, button, x, y)
        if (game.state == 'play' && !game.replay && game.recording && game.recording.length < 8000){
            game.recording.push([game.tick, rightClick ? 2 : 1, Math.round(mouse.x*10)/10, Math.round(mouse.y*10)/10]);
        }
        if (game.state != 'play'){
            // menu / briefing / debrief screens consume all clicks
            game.click(ev,rightClick);
            return;
        }
	        if(mouse.y <= game.viewportTop && mouse.y > game.viewportTop - 15){
                // Tab Area Clicked    
                if (mouse.x>=0 && mouse.x< 160){
                    // Options button: return to main menu
                    game.quitToMenu();
                } else if (mouse.x>=320 && mouse.x< 480){
	                // Score button clicked
	                //alert ('Score button clicked');
                } else    if (mouse.x>=480 && mouse.x< 640){
                    // Sidebar button clicked
                    //alert ('Sidebar button clicked');
                    sidebar.visible = !sidebar.visible;
                } 
            } else if(mouse.y >= game.viewportTop && mouse.y <= game.viewportTop+game.viewportHeight){
                //Game Area Clicked
                if (sidebar.visible && mouse.x>sidebar.left){
                    //alert ('sidebar clicked');
                    sidebar.click(ev,rightClick);
                } else {
                    game.click(ev,rightClick);
                    //alert('game area clicked');
                }
                
	        }    
	    },
	    listenEvents: function(){
	        $('#canvas').mousemove(function(ev) {
	            var offset = $('#canvas').offset();
	            var scale = canvas.offsetWidth ? LOGIC_W / canvas.offsetWidth : 1;
    			mouse.x = (ev.pageX - offset.left) * scale;
    			mouse.y = (ev.pageY - offset.top) * scale;  
    			

    			mouse.gridX = Math.floor((mouse.gameX) / game.gridSize);
    			mouse.gridY = Math.floor((mouse.gameY) / game.gridSize);
                mouse.isOverFog = fog.isOver(mouse.gameX,mouse.gameY);
    			//mouse.panDirection = mouse.handlePanning();
    			//mouse.showAppropriateCursor();
    			if (mouse.buttonPressed){
    			    if (Math.abs(mouse.dragX -mouse.gameX) > 5 ||
    			        Math.abs(mouse.dragY - mouse.gameY) > 5){
    			            mouse.dragSelect = true
    			        }
    			} else {
    			    mouse.dragSelect = false;
    			}         
	        });
	        
	        $('#canvas').click(function(ev) {
	            //Handle click hotspots
	            mouse.click(ev,false);
	            mouse.dragSelect = false;	            
	            return false;
	        });
	        
	        $('#canvas').mousedown(function(ev) {
	            if(ev.which == 1){
	                mouse.buttonPressed = true;
	                mouse.dragX = mouse.gameX;
	                mouse.dragY = mouse.gameY;
	                ev.preventDefault();
	            }
	            return false;
	        });
	        
	        $('#canvas').bind('contextmenu',function(ev){
	            mouse.click(ev,true);
	            return false;
	        });
	        
	        $('#canvas').mouseup(function(ev) {
	            if(ev.which ==1){
	                if (mouse.dragSelect){
	                    if (!ev.shiftKey){
    			            game.clearSelection();
    			        }
    			        var x1 = Math.min(mouse.gameX,mouse.dragX);
                	    var y1 = Math.min(mouse.gameY,mouse.dragY);
                	    var x2 = Math.max(mouse.gameX,mouse.dragX);
                	    var y2 = Math.max(mouse.gameY,mouse.dragY);
                        for (var i = game.units.length - 1; i >= 0; i--){
                            var unit = game.units[i];
                            if(!unit.selected && unit.team==game.currentLevel.team && x1<= unit.x*game.gridSize && x2 >= unit.x*game.gridSize
                                && y1<= unit.y*game.gridSize && y2 >= unit.y*game.gridSize){
                                    game.selectItem(unit,ev.shiftKey);
                                }
                        };
    			        //mouse.dragSelect = false;
	                }
	                mouse.buttonPressed = false;
	            }
	            return false;
	        });
	        
	        $('#canvas').mouseleave(function(ev) {
	            mouse.insideCanvas = false;
	        });
	        
	        $('#canvas').mouseenter(function(ev) {
	            mouse.buttonPressed = false;
	            mouse.insideCanvas = true;
	        });	        
	        
	        
	        $(document).keypress(function(ev) {
	            game.keyPressed(ev);
	        });
	        // Engine v3: touch controls (tap = left click, drag = pan, circle = RMB)
	        game.touchRmbRect = {x:396, y:442, w:56, h:56};
	        var touchState = {down:false, startX:0, startY:0, panned:false, rmbDown:false};
	        function touchPos(t){
	            var p = t.touches[0] || t.changedTouches[0];
	            if (!p){ return {x:-1, y:-1}; }
	            var rect = canvas.getBoundingClientRect();
	            var sx = rect.width ? LOGIC_W / rect.width : 1;
	            var sy = rect.height ? LOGIC_H / rect.height : 1;
	            return {x:(p.clientX - rect.left)*sx, y:(p.clientY - rect.top)*sy};
	        }
	        canvas.addEventListener('touchstart', function(ev){
	            ev.preventDefault();
	            game.touchOn = true;
	            var p = touchPos(ev); if (p.x < 0){ return; }
	            var r = game.touchRmbRect;
	            if (p.x >= r.x && p.x <= r.x+r.w && p.y >= r.y && p.y <= r.y+r.h){
	                touchState.rmbDown = true;
	                return;
	            }
	            touchState.down = true; touchState.panned = false;
	            touchState.startX = p.x; touchState.startY = p.y;
	        }, {passive:false});
	        canvas.addEventListener('touchmove', function(ev){
	            if (!touchState.down){ return; }
	            ev.preventDefault();
	            var p = touchPos(ev); if (p.x < 0){ return; }
	            if (!touchState.panned && (Math.abs(p.x-touchState.startX) > 12 || Math.abs(p.y-touchState.startY) > 12)){
	                touchState.panned = true;
	            }
	            if (touchState.panned && game.state == 'play' && game.currentLevel){
	                game.viewportX += (p.x - touchState.startX);
	                game.viewportY += (p.y - touchState.startY);
	                var mw = game.currentLevel.mapImage.width||744, mh = game.currentLevel.mapImage.height||744;
	                var vw = game.viewportWidth||480, vh = game.viewportHeight||480;
	                if (game.viewportX < 0){ game.viewportX = 0; }
	                if (game.viewportY < 0){ game.viewportY = 0; }
	                if (game.viewportX > mw - vw){ game.viewportX = mw - vw; }
	                if (game.viewportY > mh - vh){ game.viewportY = mh - vh; }
	                touchState.startX = p.x; touchState.startY = p.y;
	            }
	        }, {passive:false});
	        canvas.addEventListener('touchend', function(ev){
	            ev.preventDefault();
	            var r = game.touchRmbRect;
	            if (touchState.rmbDown){
	                touchState.rmbDown = false;
	                var p = touchPos(ev);
	                if (p.x >= r.x && p.x <= r.x+r.w && p.y >= r.y && p.y <= r.y+r.h){
	                    mouse.x = p.x; mouse.y = p.y;
	                    mouse.gameX = p.x + game.viewportX - game.viewportLeft;
	                    mouse.gameY = p.y + game.viewportY - game.viewportTop;
	                    mouse.gridX = Math.floor(mouse.gameX / game.gridSize);
	                    mouse.gridY = Math.floor(mouse.gameY / game.gridSize);
	                    mouse.isOverFog = fog.isOver(mouse.gameX, mouse.gameY);
	                    mouse.insideCanvas = true;
	                    mouse.click({}, true);
	                }
	                return;
	            }
	            if (!touchState.down){ return; }
	            var wasPan = touchState.panned;
	            touchState.down = false;
	            if (wasPan){ return; }
	            var p = touchPos(ev);
	            if (p.x < 0){ return; }
	            mouse.x = p.x; mouse.y = p.y;
	            mouse.gameX = p.x + game.viewportX - game.viewportLeft;
	            mouse.gameY = p.y + game.viewportY - game.viewportTop;
	            mouse.gridX = Math.floor(mouse.gameX / game.gridSize);
	            mouse.gridY = Math.floor(mouse.gameY / game.gridSize);
	            mouse.isOverFog = fog.isOver(mouse.gameX, mouse.gameY);
	            mouse.insideCanvas = true;
	            mouse.click({}, false);
	            mouse.dragSelect = false;
	        }, {passive:false});
	        
	    },
	    loaded:false,
	    preloadCount:0,
	    loadedCount:0,
	    preloadImage:preloadImage,
	    spriteImage:null,
	    cursors:[],
    	cursorCount:0,
	    loadCursor:function(name,x,y,imageCount,cursorSpeed){
	        if(!x && !y){
	            x = 0;
	            y = 0;
	        }
	        if(!cursorSpeed){
	            cursorSpeed = 1;
	        }
	        if(!imageCount){
	            imageCount = 1;
	        }
	        this.cursors[name] = {x:x,y:y,name:name,count:imageCount,spriteOffset:this.cursorCount,cursorSpeed:cursorSpeed};
	        this.cursorCount += imageCount;
	        
	    },
	    loadAllCursors:function(){
	        mouse.spriteImage = this.preloadImage('cursors.png');
	        mouse.loadCursor('attack',15,12,8);
	        mouse.loadCursor('big_detonate',15,12,3);
            mouse.loadCursor('build_command',15,12,9);
            mouse.loadCursor('default');
            mouse.loadCursor('detonate',15,12,3);
            mouse.loadCursor('load_vehicle',15,12,3,2);
            
            mouse.loadCursor('unknown');
            mouse.loadCursor('unknown');
            mouse.loadCursor('move',15,12);
            mouse.loadCursor('no_default');
            mouse.loadCursor('no_move',15,12);
            
            mouse.loadCursor('no_pan_bottom', 15,24); 
            mouse.loadCursor('no_pan_bottom_left',0,24);
            mouse.loadCursor('no_pan_bottom_right',30,24); 
            mouse.loadCursor('no_pan_left',0,12); 
            mouse.loadCursor('no_pan_right', 30,12);
            mouse.loadCursor('no_pan_top', 15,0);
            mouse.loadCursor('no_pan_top_left',0,0);
            mouse.loadCursor('no_pan_top_right', 30,0);
            
            mouse.loadCursor('no_repair',15,0);
            mouse.loadCursor('no_sell',15,12);
            
            mouse.loadCursor('pan_bottom', 15,24); 
            mouse.loadCursor('pan_bottom_left',0,24);
            mouse.loadCursor('pan_bottom_right',30,24); 
            mouse.loadCursor('pan_left',0,12); 
            mouse.loadCursor('pan_right', 30,12);
            mouse.loadCursor('pan_top', 15,0);
            mouse.loadCursor('pan_top_left',0,0);
            mouse.loadCursor('pan_top_right', 30,0);
            mouse.loadCursor('repair',15,0,24);
            mouse.loadCursor('select',15,12,6,2); 
            mouse.loadCursor('sell',15,12,24);
	    }
	}; 
	
	var game = {
	    screenWidth:LOGIC_W,
	    screenHeight:LOGIC_H,
	    viewportTop:35,
	    viewportLeft:0,
	    viewportX:0,
	    viewportY:0,
	    viewportDeltaX:0,
	    viewportDeltaY:0,
	    gridSize:24,
	    animationLoop:null,
	    animationTimeout:50,
    step:false,
    rafId:null,
    acc:0,
    lastTs:0,
    // Engine v3: tick clocks (deterministic periodics), replay + editor state
    tick:0, aiClock:0, statusClock:0, tibClock:0, tibGrown:0,
    wipe:null, replay:null, recording:null,
    seed:0, skirmishSeed:0, scudMode:false,
    editorFaction:'gdi', editorIndex:0, replayList:[],
    touchOn:false, overlayEl:null,
	    debugMode:false,
	    speedAdjustmentFactor:0.2,
	    setViewport:function(){
    	    context.beginPath();
    	    this.viewportWidth = (sidebar.visible)?(this.screenWidth-sidebar.width):this.screenWidth;
    	    this.viewportHeight = 480;
    	    context.rect(this.viewportLeft,this.viewportTop,this.viewportWidth-this.viewportLeft,this.viewportHeight);
    	    context.clip();
    	},
    drawMap:function(){
      //context.drawImage(this.currentLevel.mapImage,0,0);
          mouse.handlePanning();
          context.drawImage(this.currentLevel.mapImage,
          this.viewportX,this.viewportY,this.viewportWidth,this.viewportHeight, 
          this.viewportLeft,this.viewportTop,this.viewportWidth,this.viewportHeight);
          // Engine v2: animated water surface over water cells
          if (gameSettings.water){ game.drawWater(); }
    	    
    	    
    	    // Create an obstruction grid from the level 
    	    game.obstructionGrid = []; // normal obstructions
    	    game.heroObstructionGrid = []; // Cannot see in fog, so pretend
    	    game.buildingObstructionGrid = [];  // Cannot build on fog; Cannot build on bib
    	    
    	    for (var y=0; y < this.currentLevel.obstructionGrid.length; y++) {
    	        game.obstructionGrid[y] = [];
    	        game.heroObstructionGrid[y] = [];
    	        game.buildingObstructionGrid[y] = [];
    	       for (var x=0; x < this.currentLevel.obstructionGrid[y].length; x++) {
    	           game.obstructionGrid[y][x] = this.currentLevel.obstructionGrid[y][x];
    	           game.heroObstructionGrid[y][x] = this.currentLevel.obstructionGrid[y][x];
    	           game.buildingObstructionGrid[y][x] = this.currentLevel.obstructionGrid[y][x];
	           }
    	    }
            
    	    for (var i = this.buildings.length - 1; i >= 0; i--){
    	        var bldng = this.buildings[i];
    	        for (var y = 0;y<bldng.gridShape.length;y++){
    	            for(var x = 0;x<bldng.gridShape[y].length;x++){
    	                if(bldng.gridShape[y][x]==1){
    	                    game.obstructionGrid[y+bldng.y][x+bldng.x] = 1;
    	                    game.heroObstructionGrid[y+bldng.y][x+bldng.x] = 1;
    	                    game.buildingObstructionGrid[y+bldng.y][x+bldng.x] = 1;

    	                    //include an extra row for bib as a no building zone
    	                    if(y == bldng.gridShape.length-1){
    	                        game.buildingObstructionGrid[y+1+bldng.y][x+bldng.x] = 1;
    	                    }
    	                }
    	            }
    	        }

    	    };
    	    for (var i = this.turrets.length - 1; i >= 0; i--){
    	        game.obstructionGrid[this.turrets[i].y][this.turrets[i].x] = 1;
    	        game.heroObstructionGrid[y+bldng.y][x+bldng.x] = 1;
    	        game.buildingObstructionGrid[y+bldng.y][x+bldng.x] = 1;
    	    };
    	    
    	    
    	    for (var i = this.units.length - 1; i >= 0; i--){
    	            var unit = this.units[i];
    	        
    	            var x = unit.x;
        	        var y = unit.y;
        	        //var collisionRadius = unit.collisionRadius/game.gridSize;
        	        game.buildingObstructionGrid[Math.floor(y)][Math.floor(x)] = 1;
    	            //game.obstructionGrid[Math.floor(y-collisionRadius)][Math.floor(x-collisionRadius)] = 1;
    	            //game.obstructionGrid[Math.floor(y-collisionRadius)][Math.floor(x+collisionRadius)] = 1;
    	            //game.obstructionGrid[Math.floor(y+collisionRadius)][Math.floor(x-collisionRadius)] = 1;
    	            //game.obstructionGrid[Math.floor(y+collisionRadius)][Math.floor(x+collisionRadius)] = 1;
    	        
    	    };
    	    
    	    for (var i = this.overlay.length - 1; i >= 0; i--){
    	        var over= this.overlay[i];
                 if(over.name == 'tree'){
                    game.obstructionGrid[over.y][over.x] = 1;
                    game.heroObstructionGrid[over.y][over.x] = 1;
                    game.buildingObstructionGrid[over.y][over.x] = 1;
                } else if(over.name == 'trees'){
                    game.obstructionGrid[over.y][over.x] = 1;
                    game.obstructionGrid[over.y][over.x+1] = 1;
                    game.heroObstructionGrid[over.y][over.x] = 1;
                    game.heroObstructionGrid[over.y][over.x+1] = 1;
                    game.buildingObstructionGrid[over.y][over.x] = 1;
                    game.buildingObstructionGrid[over.y][over.x+1] = 1;
                }else if(over.name == 'tiberium'){
                    game.buildingObstructionGrid[over.y][over.x] = 1;
                }
    	    };
    	    
    	    
    	    // If hero cannot see under fog, he assumes he can travel there... 
    	    // when he sees the building, he goes oops!!! and then starts avoiding it....
    	    
    	    // Buildings can't be built on fog either
    	    for (var y=0; y < game.heroObstructionGrid.length; y++) {
    	       for (var x=0; x < game.heroObstructionGrid[y].length; x++) {
    	           if(fog.isOver((x+0.5)*game.gridSize,(y+0.5)*game.gridSize)){
    	               //game.heroObstructionGrid[y][x] = 0;
    	               game.buildingObstructionGrid[y][x] = 1;
    	           }
	           }
    	    }
    	    
    	},
    	controlGroups:[],
    	keyPressed:function(ev){
    	    var keyCode = ev.which;
    	    var ctrlPressed = ev.ctrlKey;
    	    // P pauses the battle
    	    if (keyCode == 80 && game.state == 'play'){
    	        game.paused = !game.paused;
    	        return;
    	    }
    	    // M toggles music
    	    if (keyCode == 77){
    	        music.toggleMute();
    	        return;
    	    }
    	    // F toggles fullscreen
    	    if (keyCode == 70){
    	        try {
    	            if (document.fullscreenElement){ document.exitFullscreen(); }
    	            else if (canvas.requestFullscreen){ canvas.requestFullscreen(); }
    	        } catch(e){}
    	        return;
    	    }
    	    // arrow keys scroll the battlefield
    	    if (keyCode >= 37 && keyCode <= 40 && game.state == 'play' && game.currentLevel && game.currentLevel.mapImage){
    	        var mw = game.currentLevel.mapImage.width||744, mhh = game.currentLevel.mapImage.height||744;
    	        var vw = game.viewportWidth||480, vh = game.viewportHeight||480;
    	        if (keyCode==37){ game.viewportX = Math.max(0, game.viewportX-48); }
    	        if (keyCode==39){ game.viewportX = Math.min(mw-vw, game.viewportX+48); }
    	        if (keyCode==38){ game.viewportY = Math.max(0, game.viewportY-48); }
    	        if (keyCode==40){ game.viewportY = Math.min(mhh-vh, game.viewportY+48); }
    	        if (ev.preventDefault){ ev.preventDefault(); }
    	        return;
    	    }
    	    // Engine v3: tactical hotkeys (A select all / T halt / X sell / ESC clear)
    	    if (game.state == 'play'){
    	        if (keyCode == 65 || keyCode == 97){
    	            game.clearSelection();
    	            for (var iu=0; iu<game.units.length; iu++){
    	                var uu = game.units[iu];
    	                if (uu.team == game.currentLevel.team && !uu.isShip && !uu.isMine){ game.selectItem(uu, true); }
    	            }
    	            return;
    	        }
    	        if (keyCode == 84 || keyCode == 116){
    	            for (var tu=0; tu<game.selectedUnits.length; tu++){
    	                if (game.selectedUnits[tu].status != 'destroy'){ game.selectedUnits[tu].orders = {type:'guard'}; }
    	            }
    	            return;
    	        }
    	        if (keyCode == 88 || keyCode == 120){
    	            sidebar.sellMode = !sidebar.sellMode;
    	            return;
    	        }
    	    }
    	    if (keyCode == 27){
    	        if (game.state == 'play'){ game.clearSelection(); }
    	        return;
    	    }
    	    //keys from 0 to 9 pressed
    	    if (keyCode >= 48 && keyCode <= 57) {
    	        var keyNumber = (keyCode-48)
    	        if (ctrlPressed){
    	            if (game.selectedItems.length > 0){
    	                game.controlGroups[keyNumber] = $.extend([],game.selectedItems);
    	                //console.log(keyNumber + ' now has ' +game.controlGroups[keyNumber].length +' items');
    	            }
    	            //console.log ("Pressed Ctrl"+ (keyNumber-48));   
    	        } else {
    	            if (game.controlGroups[keyNumber]){
    	                game.clearSelection();
    	                //console.log ("Pressed"+ (keyNumber));
    	                //console.log(game.controlGroups[keyNumber].length)
    	                for (var i = game.controlGroups[keyNumber].length - 1; i >= 0; i--){
    	                    if (game.controlGroups[keyNumber][i].status=='destroy'){
    	                        game.controlGroups[keyNumber].splice(i,1);
    	                    } else {
    	                        game.selectItem(game.controlGroups[keyNumber][i]);
    	                    }
    	                    
    	                    //console.log ('selecting '+game.controlGroups[keyNumber][i].name)
    	                };
    	            }
    	            
    	        }
    	        
    	    }
    	},
    	highlightGrid: function(i,j,width,height,optionalImage){
            //alert('('+i+','+j+')');
            var gridSize = game.gridSize;
            
            if (optionalImage && $(optionalImage).is('img')){
                context.drawImage(optionalImage,i*gridSize+game.viewportAdjustX,j*gridSize + game.viewportAdjustY,width*gridSize,height*gridSize);
            } else {
                if (optionalImage){
                    context.fillStyle = optionalImage;
                } else {
                    context.fillStyle = 'rgba(225,225,225,0.5)';
                }
                context.fillRect(i*gridSize+game.viewportAdjustX,j*gridSize + game.viewportAdjustY,width*gridSize,height*gridSize);
            }
        },
    	drawGrid: function(){
    	    var gridSize = game.gridSize;
    	    var mapWidth = game.currentLevel.mapImage.width;
    	    var mapHeight = game.currentLevel.mapImage.height;
    	    var viewportX = game.viewportX;
    	    var viewportY = game.viewportY;
    	    
    	    var gridWidth = mapWidth/gridSize;
    	    var gridHeight = mapHeight/gridSize;
    	    context.beginPath();
    	    context.strokeStyle = 'rgba(30,0,0,.6)';
    	    for (var i=0; i < gridWidth ; i++) {
    	        context.moveTo(i*gridSize-viewportX+game.viewportLeft,0-viewportY+game.viewportTop);
    	        context.lineTo(i*gridSize-viewportX+game.viewportLeft,mapHeight-viewportY+game.viewportTop);
    	    }
    	    for (var i=0; i < gridHeight; i++) {
    	        context.moveTo(0-viewportX+game.viewportLeft,i*gridSize-viewportY+game.viewportTop);
    	        context.lineTo(mapWidth-viewportX+game.viewportLeft,i*gridSize-viewportY+game.viewportTop);
    	    }
    	    context.stroke();
    	    
    	    
    	    
    	    for (var i = game.obstructionGrid.length - 1; i >= 0; i--){
    	       for (var j = game.obstructionGrid[i].length - 1; j >= 0; j--){
    	           if(game.heroObstructionGrid[i][j] == 1){
    	               game.highlightGrid(j,i,1,1,'rgba(100,0,0,0.5)');
    	           }
    	       };
    	    };
    	    
    	},
    	units:[],
    	buildings:[],
    	turrets:[],
    	overlay:[],
    	bullets:[],
    	explosions:[],
    	lasers:[],
    	superFx:[],
    	smoke:[],
    	decals:[],
    	debris:[],
    	shakeT:0,
    	shakeAmp:0,
    	fireBullet:function(bullet){
    	    bullet.x = bullet.x - 0.5*Math.sin(bullet.angle);
            bullet.y = bullet.y - 0.5*Math.cos(bullet.angle);
            bullet.range = bullet.range - 0.5;
            //alert(bullet.x +' '+bullet.y)
            this.bullets.push(bullet);
            // Engine v3: tick-based reload countdown (deterministic for replays)
            bullet.source.bulletFiring = true;
            bullet.source.reloadTicks = Math.max(2, Math.round((bullet.source.reloadTime||2000)/50));
    	},
    	drawBullets:function(){
    	    
    	    for (var j = this.bullets.length - 1; j >= 0; j--){
    	        var bullet = this.bullets[j];
    	           
        if (game.step){
            bullet.speed=5;
            bullet.range = bullet.range - 0.1*bullet.speed;
            bullet.x = bullet.x - 0.1*bullet.speed*Math.sin(bullet.angle);
            bullet.y = bullet.y - 0.1*bullet.speed*Math.cos(bullet.angle);
        }

                var x = (bullet.x*game.gridSize);
        var y = (bullet.y*game.gridSize);
                //alert(x + ' ' + y)

        if(game.step && !bullet.dead){
            var overObject;
        	        for (var i = game.units.length - 1; i >= 0; i--){
            	        if(game.units[i].underPoint && game.units[i].underPoint(x,y) && game.units[i].team != bullet.source.team){
                            overObject = game.units[i];
            	            break;
            	        }
            	    };
            	    for (var i = game.buildings.length - 1; i >= 0; i--){
            	        if(game.buildings[i].underPoint(x,y)){
            	            overObject = game.buildings[i];
            	            break;
            	        }
            	    };
            	    
            	    for (var i = game.turrets.length - 1; i >= 0; i--){
            	        if(game.turrets[i].underPoint(x,y)){
            	            overObject = game.turrets[i];
            	            break;
            	        }
            	    };

                    if (overObject){
                        bullet.dead = true;
                        overObject.hitFlash = 3;
                        if ((bullet.damage||10) >= 14 && game.decals.length < 240){
                            game.decals.push({t:'scorch', x:bullet.x, y:bullet.y, r:6, age:0});
                        }
                        //alert(overObject.health);
                        overObject.health = overObject.health - Math.floor((bullet.damage?bullet.damage:10)+10*Math.random());
                        if (overObject.health <= 0){
                            overObject.status = 'destroy';
                            // veterancy: credit the killer and promote (C&C2/RA style)
                            var src = bullet.source;
                            if (src && src.team != overObject.team && src.status != 'destroy'){
                                src.kills = (src.kills||0) + 1;
                                if (src.kills == 3 && !src.rank){
                                    src.rank = 1;
                                    src.damage = Math.round((src.damage||10)*1.3);
                                    src.health = Math.min(src.hitPoints, src.health + src.hitPoints*0.25);
                                } else if (src.kills == 7 && src.rank == 1){
                                    src.rank = 2;
                                    src.damage = Math.round(src.damage*1.25);
                                    src.health = Math.min(src.hitPoints, src.health + src.hitPoints*0.25);
                                }
                            }
                        }
                        game.explosions.push({x:bullet.x,y:bullet.y,age:0,
                            big:(bullet.damage||10) >= 14});
                    }
        }
        if (!bullet.dead){
        // tracer shell with a short tail (drawn every frame; physics only ticks)
   	        var tx = x+game.viewportAdjustX, ty = y+game.viewportAdjustY;
    	            context.fillStyle = 'rgba(255,160,40,0.55)';
                    context.fillRect(tx + 2.4*Math.sin(bullet.angle), ty + 2.4*Math.cos(bullet.angle), 2, 2);
    	            context.fillStyle = '#ffe9a0';
                    context.fillRect(tx-1, ty-1, 3, 3);
    	        }
    	        
                //alert(x +' '+y)
                if (bullet.range<=0){
                    //bullet.source.bulletFiring = false;
                    this.bullets.splice(j,1);
                }
                
    	    };
    	    
    	    // rising battle smoke (damaged structures)
        for (var j = this.smoke.length - 1; j >= 0; j--){
            var sm = this.smoke[j];
            if (game.step){
                sm.age++; sm.y -= 0.035; sm.x += sm.drift;
                if (sm.age > 26){ this.smoke.splice(j,1); continue; }
            }
            var st = sm.age/26;
    	        context.beginPath();
    	        if (sm.fire && sm.age < 7){
    	            context.fillStyle = 'rgba(255,'+(150-Math.floor(st*120))+',40,'+(0.55*(1-st))+')';
    	        } else {
    	            var gv = 70 + Math.floor(60*st);
    	            context.fillStyle = 'rgba('+gv+','+gv+','+gv+','+(0.34*(1-st))+')';
    	        }
    	        context.arc(sm.x*game.gridSize+game.viewportAdjustX, sm.y*game.gridSize+game.viewportAdjustY,
    	            2+st*5, 0, 2*Math.PI);
    	        context.fill();
    	    };
    // impact explosions (age advances on ticks; drawn every frame)
    for (var j = this.explosions.length - 1; j >= 0; j--){
        var ex = this.explosions[j];
        if (ex.flash){
            if (game.step){
                ex.age++;
                if (ex.age > 3){ this.explosions.splice(j,1); continue; }
            }
            var fpx = ex.x*game.gridSize + game.viewportAdjustX;
            var fpy = ex.y*game.gridSize + game.viewportAdjustY;
            context.beginPath();
            context.fillStyle = 'rgba(255,235,150,'+(0.85*(1-ex.age/3))+')';
            context.arc(fpx, fpy, 4*(1-ex.age/4), 0, 2*Math.PI);
            context.fill();
            continue;
        }
        var life = ex.big ? 14 : 9;
        if (game.step){
            ex.age++;
            if (ex.age > life){ this.explosions.splice(j,1); continue; }
        }
        var px = ex.x*game.gridSize + game.viewportAdjustX;
    	        var py = ex.y*game.gridSize + game.viewportAdjustY;
    	        var t = ex.age/life;
    	        var r = (ex.big ? 15 : 9) * (0.4 + 0.6*t);
    	        var grd = context.createRadialGradient(px, py, 0, px, py, r);
    	        grd.addColorStop(0, 'rgba(255,245,200,'+(0.85*(1-t))+')');
    	        grd.addColorStop(0.45, 'rgba(255,'+Math.floor(170-130*t)+',40,'+(0.7*(1-t))+')');
    	        grd.addColorStop(1, 'rgba(70,40,20,0)');
    	        context.fillStyle = grd;
    	        context.beginPath();
    	        context.arc(px, py, r, 0, 2*Math.PI);
    	        context.fill();
        // Engine v3: expanding shockwave ring + white impact core
        if (t < 0.8){
            var ringR = (ex.big ? 26 : 16) * (0.25 + 0.75*t);
            context.strokeStyle = 'rgba(255,210,140,'+(0.5*(1-t))+')';
            context.lineWidth = ex.big ? 2.5 : 1.5;
            context.beginPath(); context.arc(px, py, ringR, 0, 2*Math.PI); context.stroke();
            context.lineWidth = 1;
        }
        if (ex.age < 2){
            context.fillStyle = 'rgba(255,255,255,'+(0.9*(1-ex.age/2))+')';
            context.beginPath(); context.arc(px, py, (ex.big?7:4)*Math.max(0.25, 1-ex.age/3), 0, 2*Math.PI); context.fill();
        }
        if (game.step && ex.big && ex.age==2){
            for (var db=0; db<fxCap(5); db++){
                var dth = Math.random()*2*Math.PI, dv = 0.05+Math.random()*0.09;
                game.debris.push({x:ex.x, y:ex.y, vx:Math.cos(dth)*dv, vy:Math.sin(dth)*dv, age:0});
            }
        }
    	    };
    // flying debris
    for (var j = game.debris.length - 1; j >= 0; j--){
        var de = game.debris[j];
        if (game.step){
            de.age++; de.x += de.vx; de.y += de.vy; de.vx *= 0.88; de.vy *= 0.88;
            if (de.age > 15){ game.debris.splice(j,1); continue; }
        }
        context.fillStyle = 'rgba(40,32,24,'+(0.8*(1-de.age/15))+')';
        context.fillRect(de.x*game.gridSize+game.viewportAdjustX, de.y*game.gridSize+game.viewportAdjustY, 2, 2);
    };
    	    
    // energy beams (Obelisk of Light)
    for (var j = this.lasers.length - 1; j >= 0; j--){
        var lz = this.lasers[j];
        if (game.step){
            lz.age++;
            if (lz.age > 10){ this.lasers.splice(j,1); continue; }
        }
        var a = 1 - lz.age/10;
    	        var x1 = lz.x1*game.gridSize + game.viewportAdjustX;
    	        var y1 = lz.y1*game.gridSize + game.viewportAdjustY;
    	        var x2 = lz.x2*game.gridSize + game.viewportAdjustX;
    	        var y2 = lz.y2*game.gridSize + game.viewportAdjustY;
    	        context.lineWidth = 4;
    	        context.strokeStyle = 'rgba(255,50,30,'+(0.35*a)+')';
    	        context.beginPath(); context.moveTo(x1,y1); context.lineTo(x2,y2); context.stroke();
    	        context.lineWidth = 1.5;
    	        context.strokeStyle = 'rgba(255,230,200,'+a+')';
    	        context.beginPath(); context.moveTo(x1,y1); context.lineTo(x2,y2); context.stroke();
    	        context.lineWidth = 1;
    	    };
    	},
    	drawObjects:function(){
    	    var objects = [];
    	    var myTeam = game.currentLevel ? game.currentLevel.team : 'gdi';
    	    var tally = function(item){
    	        if (game.stats){
    	            if (item.team == myTeam){ game.stats.lost++; } else { game.stats.destroyed++; }
    	        }
    	        sounds.play(item.type=='building'||item.type=='turret' ? 'explosion_big' : 'explosion_small');
    	    };
    	    for (var i = this.buildings.length - 1; i >= 0; i--){
    	        if(this.buildings[i].status == 'destroy'){
    	            tally(this.buildings[i]);
    	            this.buildings.splice(i,1);
    	        }
    	    };
    	    
    	    for (var i = this.units.length - 1; i >= 0; i--){
    	        if(this.units[i].status == 'destroy'){
    	            tally(this.units[i]);
    	            this.units.splice(i,1);
    	        }
    	    };
    	    
    	    for (var i = this.turrets.length - 1; i >= 0; i--){
    	        if(this.turrets[i].status == 'destroy'){
    	            tally(this.turrets[i]);
    	            this.turrets.splice(i,1);
    	        }
    	    };
    	    
    	    for (var i = this.selectedItems.length - 1; i >= 0; i--){
    	        if(this.selectedItems[i].status == 'destroy'){
    	            this.selectedItems.splice(i,1);
    	        }
    	    };
    	    
            for (var i = this.selectedAttackers.length - 1; i >= 0; i--){
    	        if(this.selectedAttackers[i].status == 'destroy'){
    	            this.selectedAttackers.splice(i,1);
    	        }
    	    };
    	    
    	    for (var i = this.selectedUnits.length - 1; i >= 0; i--){
    	        if(this.selectedUnits[i].status == 'destroy'){
    	            this.selectedUnits.splice(i,1);
    	        }
    	    };
    	    
    	    $.merge(objects,this.units);
    	    $.merge(objects,this.buildings);
    	    $.merge(objects,this.overlay);
    	    $.merge(objects,this.turrets);
    	    
    	    var cgY=function(obj){
    	        if (obj.type=="building"){
    	            return obj.y+obj.gridShape.length/2;
    	        } 
    	        return obj.y
    	    }
    	    objects.sort(function(a,b){
    	        return cgY(b)-cgY(a);
    	        //return b.y - a.y;
    	    });
    	    
    	    for (var i = this.overlay.length - 1; i >= 0; i--){
    	        var overlay = this.overlay[i];
    	        if(overlay.name=='tiberium'){
    	            overlay.draw();
    	        }
	        };
    	    
    // Engine v2: cull objects outside the viewport (with a margin for tall/offset sprites)
    var vx0 = game.viewportLeft, vy0 = game.viewportTop;
    var vx1 = game.viewportLeft + (game.viewportWidth||game.screenWidth), vy1 = game.viewportTop + (game.viewportHeight||480);
    var cgs = game.gridSize, culm = 32;
    for (var i = objects.length - 1; i >= 0; i--){
        if (objects[i].name != 'tiberium'){
            var fo = objects[i];
            var isV = (fo.type=='vehicle');
            var fleft = fo.x*cgs + game.viewportAdjustX + (isV ? (fo.pixelOffsetX||0) : 0);
            var ftop  = fo.y*cgs + game.viewportAdjustY + (isV ? (fo.pixelOffsetY||0) : 0);
            var fright = fleft + (isV ? (fo.pixelWidth||16) : (fo.gridWidth||1)*cgs);
            var fbottom = ftop + (isV ? (fo.pixelHeight||16) : (fo.gridHeight||1)*cgs);
            if (fright < vx0 - culm || fleft > vx1 + culm || fbottom < vy0 - culm || ftop > vy1 + culm){
                continue;
            }
            fo.draw();
            if (fo.hitFlash > 0){
                if (game.step) fo.hitFlash--;
                context.fillStyle = 'rgba(255,255,255,0.38)';
    	                if (fo.type=='building' || fo.type=='turret'){
    	                    context.fillRect(fo.x*game.gridSize+game.viewportAdjustX,
    	                        fo.y*game.gridSize+game.viewportAdjustY,
    	                        (fo.gridWidth||1)*game.gridSize, (fo.gridHeight||1)*game.gridSize);
    	                } else {
    	                    context.beginPath();
    	                    context.arc(fo.x*game.gridSize+game.viewportAdjustX,
    	                        fo.y*game.gridSize+game.viewportAdjustY,
    	                        (fo.pixelWidth||16)/2 + 2, 0, 2*Math.PI);
    	                    context.fill();
    	                }
    	            }
    	        }
    	       
    	    };
    	    
    	    
    	    /*for (var i = this.units.length - 1; i >= 0; i--){
    	       this.units[i].draw();
    	    };
    	    
    	    for (var i = this.buildings.length - 1; i >= 0; i--){
    	       this.buildings[i].draw();
    	    };*/
    	},
    	moveObjects:function(){
    	    for (var i = this.units.length - 1; i >= 0; i--){
    	        if(this.units[i].processOrders){
    	            this.units[i].processOrders();
    	        }
    	        this.units[i].move();
    	    };
    	    for (var i = this.turrets.length - 1; i >= 0; i--){
    	        if(this.turrets[i].processOrders){
    	            this.turrets[i].processOrders();
    	        }
    	        this.turrets[i].move();
    	    };
    	},
    	showDebugger:function(){
    	    var getKeys = function(item) {
    	        var html = '<ul>';
    	        for (key in item){
    	            if (item.hasOwnProperty(key)) {
    	                var o = item[key];
    	                if (typeof o != "function" || o === null){
    	                    
    	                    if(typeof o == "object"){
    	                        html += "<li>"+key+" : ";
    	                        if(o instanceof HTMLImageElement){
    	                            html += (o.src).replace(/^.+images\//,'');
    	                        } else if (o instanceof Array) {
        	                        html += 'Array['+o.length+']';
        	                    } else {
    	                            html += 'Object';//getKeys(o);
    	                        }    
    	                    } else {
    	                        html += "<li>"+key+" : "+o+"</li>";
    	                    }
    	                     
    	                }
    	                
	                }
    	        }
    	        html += "</ul>";
    	        return html;
    	    };
    	    var html = "";
    	    
    	    html += "Level";
    	    html += getKeys(levels);
    	    html += "Mouse";
    	    html += getKeys(mouse);
    	    if(game.selectedItems.length==1){
    	        html += "Selected Item";
    	        html += getKeys(game.selectedItems[0]);
            }
    	    html += "Game";
    	    html += getKeys(game);
    	    html += "Sidebar";
            html += getKeys(sidebar);
            html += "Vehicles";
            html += getKeys(vehicles);
            html += "Buildings";
            html += getKeys(buildings);
            
            html += "Infantry";
            html += getKeys(infantry);

    	    $('#debugger').html(html);
    	},
	animate: function(){
	    // Engine v2: render one display frame into the 2x world buffer, then present
	    worldCtx.setTransform(gameScale,0,0,gameScale,0,0);
	    worldCtx.imageSmoothingEnabled = false;
	    game.renderFrame();
	    presentFrame();
	},
	startLoop: function(){
	    // Engine v2: requestAnimationFrame rendering + fixed 50ms logic timestep.
	    // Game logic (unit movement, bullets, animation frames) still ticks exactly
	    // 20 times per second, but the screen redraws every display frame, so the
	    // cursor, tooltips and pan stay fluid at any refresh rate.
	    if (this.rafId != null) return;
	    this.lastTs = 0; this.acc = 0;
	    var frame = function(ts){
	        if (game.rafId == null) return;
	        game.rafId = requestAnimationFrame(frame);
	        if (!game.lastTs){ game.lastTs = ts; }
	        var dt = ts - game.lastTs;
	        game.lastTs = ts;
	        if (dt < 0){ dt = 0; }
	        if (dt > 250){ dt = 250; }
	        game.acc += dt;
	        var step = false;
	        while (game.acc >= game.animationTimeout){ game.acc -= game.animationTimeout; step = true; }
	        game.step = step;
	        game.animate();
	    };
	    if (window.requestAnimationFrame){
	        this.rafId = requestAnimationFrame(frame);
	    } else {
	        this.rafId = setInterval(function(){ game.step = true; game.animate(); }, game.animationTimeout);
	    }
	},
	stopLoop: function(){
	    if (this.rafId != null){
	        if (window.cancelAnimationFrame){ cancelAnimationFrame(this.rafId); } else { clearInterval(this.rafId); }
	        this.rafId = null;
	    }
	},
	renderFrame: function(){
	    // main animation loop once game has started
	    if (game.debugMode){
    	        game.showDebugger();
    	    }
    	    
            if(levels.loaded===false || sidebar.loaded===false 
                || vehicles.loaded===false || infantry.loaded===false
                || buildings.loaded===false || turrets.loaded===false
                || overlay.loaded===false || mouse.loaded===false){
                context.clearRect(0,0,LOGIC_W,LOGIC_H);
                return;
    	        
    	    }
    	    
    	    if (game.state != 'play'){
    	        game.drawScreen();
    	        return;
    	    }
    	    
            if (game.paused){
                if (!game.pausedDrawn){
                    game.pausedDrawn = true;
                    context.fillStyle = 'rgba(0,0,0,0.55)';
                    context.fillRect(0,0,LOGIC_W,LOGIC_H);
                    context.textAlign = 'center';
                    context.fillStyle = '#e8c060';
                    context.font = '26px "Command and Conquer"';
                    context.fillText('BATTLE PAUSED', LOGIC_W/2, 240);
                    context.fillStyle = '#aaa';
                    context.font = '13px Arial';
                    context.fillText('press P to resume', LOGIC_W/2, 270);
                    context.textAlign = 'left';
                }
                return;
            }
            game.pausedDrawn = false;

            // Engine v2: fresh world buffer each battle frame (menu/pause paths keep their own repaint)
            context.clearRect(0,0,LOGIC_W,LOGIC_H);

            context.save();
    	    // Draw the top panels
    	    // Draw sidebar if appropriate
    	    // set viewport
    	    
    	    sidebar.draw();
    	    game.setViewport();
    	    
    	    game.drawMap();
    	    game.drawGroundFx();
            if (game.debugMode){
                game.drawGrid();
                
            }
    	    
    	    // Draw the map
    	    //////////////
    	    // Test scripted events and handle
    	    // Draw the overlay
    	    // Draw the buildings
    	    // Any animation if necessary
        // Engine v2: movement + orders are logic-tick work (20 Hz), not per
        // render frame — running this on every rAF frame made units move at
        // display-refresh speed (e.g. 3x on a 60 Hz monitor).
        if (game.step){
            game.moveObjects();
            // Engine v3: the logic tick advances tick-based periodics that
            // used to be wall-clock intervals (deterministic for replays).
            game.tick++;
            if ((game.aiClock = (game.aiClock+1) % 20) == 0){ game.superTick(); game.aiTick(); }
            if ((game.statusClock = (game.statusClock+1) % 60) == 0){ game.missionStatus(); }
            if (!game.paused){ game.tiberiumGrowth(); }
            // tick-based weapon reloads (was setTimeout)
            for (var rli=0; rli<this.units.length; rli++){
                var rlu = this.units[rli];
                if (rlu.bulletFiring){ rlu.reloadTicks = (rlu.reloadTicks||0) - 1; if (rlu.reloadTicks <= 0){ rlu.bulletFiring = false; } }
            }
            for (var rli=0; rli<this.turrets.length; rli++){
                var rlt = this.turrets[rli];
                if (rlt.bulletFiring){ rlt.reloadTicks = (rlt.reloadTicks||0) - 1; if (rlt.reloadTicks <= 0){ rlt.bulletFiring = false; } }
            }
            // replay playback: re-issue recorded clicks on their recorded tick
            if (game.replay && game.state == 'play'){
                var rp = game.replay;
                while (rp.idx < rp.clicks.length && rp.clicks[rp.idx][0] <= game.tick){
                    var rc = rp.clicks[rp.idx++];
                    game.replayClick(rc[1], rc[2], rc[3]);
                }
                if (rp.idx >= rp.clicks.length){ game.replay = null; }   // input stream finished - battle goes live
            }
        }
        // Draw the units
        game.drawObjects();
    	    
    	    //
    	    
    	    game.drawBullets();
    	    if(!game.debugMode){
    	        fog.draw();
    	    }
    	    
    	    game.drawSuperFx();
    	    game.drawAmbient();
    	    
    	    context.restore();
    	    
    	    
    	    game.drawMessage();
    	    // Engine v3: selected unit info card + mission transition wipe
    	    if (game.selectedUnits.length){ game.drawInfoCard(); }
    	    if (game.touchOn){ game.drawTouchRmb(); }
    	    game.drawWipe();
    	    // show appropriate mouse cursor
    	    mouse.draw();
    	    
    	    ///game.missionStatus();
    	    //
    	    
    	},
    	messageVisible:false,
    	messageHeadingVisible : true,
    	messageText:'',
    	drawMessage:function(){
    	    if(!this.messageVisible){
    	        return;
    	    }    	        
    	    context.drawImage(sidebar.messageBox,game.viewportLeft+22,game.viewportTop+150);
    	    if (!this.messageHeadingVisible){
    	        context.fillStyle = 'black';
    	        context.fillRect(265,198,120,20)
    	    }
    	    
    	    
    	    context.fillStyle = 'green';
    	    context.font = '16px "Command and Conquer"';
    	    var msgs = this.messageText.split('\n');
    	    for (var i=0; i < msgs.length; i++) {
    	        context.fillText(msgs[i],game.viewportLeft+80,game.viewportTop+200+i*18)
    	    };
    	    
    	},
    	displayMessage:function(text,displayHeader){
            this.messageText = text;
            this.messageVisible = true;
            this.messageHeadingVisible = !!displayHeader;
    	},
    	missionStatus:function(){
    	    if (game.state != 'play' || game.paused){ return; }
    	    var heroUnits=[],heroBuildings=[],heroTurrets=[],villainBuildings=[],villainUnits=[],villainTurrets=[];
    	    for (var i = game.units.length - 1; i >= 0; i--){
    	       item = game.units[i];
    	       if (item.team == game.currentLevel.team){
    	           heroUnits.push(item);
    	       } else {
    	           villainUnits.push(item);
    	       }
    	    };
    	    for (var i = game.buildings.length - 1; i >= 0; i--){
    	       item = game.buildings[i];
    	       if (item.team == game.currentLevel.team){
    	           heroBuildings.push(item);
    	       } else {
    	           villainBuildings.push(item);
    	       }
    	    };
    	    for (var i = game.turrets.length - 1; i >= 0; i--){
    	       item = game.turrets[i];
    	       if (item.team == game.currentLevel.team){
    	           heroTurrets.push(item);
    	       } else {
    	           villainTurrets.push(item);
    	       }
    	    };
    	    
    	    //alert(heroBuildings.length)
    	    if(heroUnits.length ==0  && heroBuildings.length==0){
    	       //mission failed;
    	       game.onLose();
    	       return;
    	    }
    	    if (villainTurrets.length == 0 && villainBuildings.length==0 && villainUnits.length==0){
    	        //mission accomplished
    	        game.onWin();
    	    }
    	},
    	selectedItems:[],
    	selectedAttackers:[],
    	selectedUnits:[],
    	clearSelection:function(){
    	    for (var i = this.selectedItems.length - 1; i >= 0; i--){
    	       this.selectedItems[i].selected = 0;
    	       this.selectedItems.splice(i,1);
    	    };
    	    this.selectedAttackers = [];
    	    this.selectedUnits = []
    	},
    	selectItem:function(item,shiftPressed){
    	    if (shiftPressed && item.selected){
    	        // deselect item
    	        item.selected = false;
    	        this.selectedItems.remove(item);
    	        this.selectedUnits.remove(item);
    	        this.selectedAttackers.remove(item);
    	        return;    	    
    	    }
    	    
    	    item.selected = true;
            this.selectedItems.push(item);
            //alert(1)
            if(item.type != 'building' && item.team == game.currentLevel.team){
                this.selectedUnits.push(item);
                sounds.play(item.type+'_select');
                if (item.primaryWeapon){
                    this.selectedAttackers.push(item);
                }
            }
    	},
    	click: function(ev,rightClick){
    	    
    	    if (game.state != 'play'){
    	        if (!rightClick){ game.screenClick(); }
    	        return;
    	    }
    	    
    	    // superweapon button + target selection
    	    if (game.superBtnRect && !rightClick
    	        && mouse.x>=game.superBtnRect.x && mouse.x<=game.superBtnRect.x+game.superBtnRect.w
    	        && mouse.y>=game.superBtnRect.y && mouse.y<=game.superBtnRect.y+game.superBtnRect.h){
    	        if (game.superState.ready){
    	            game.superState.targeting = !game.superState.targeting;
    	            if (game.airState){ game.airState.targeting = false; }
    	            sounds.play('button');
    	        } else {
    	            sounds.play('not_ready');
    	        }
    	        return;
    	    }
    	    if (game.airBtnRect && !rightClick
    	        && mouse.x>=game.airBtnRect.x && mouse.x<=game.airBtnRect.x+game.airBtnRect.w
    	        && mouse.y>=game.airBtnRect.y && mouse.y<=game.airBtnRect.y+game.airBtnRect.h){
    	        if (game.airState.ready){
    	            game.airState.targeting = !game.airState.targeting;
    	            if (game.superState){ game.superState.targeting = false; }
    	            sounds.play('button');
    	        } else {
    	            sounds.play('not_ready');
    	        }
    	        return;
    	    }
    	    if (game.superState && game.superState.targeting){
    	        if (rightClick){ game.superState.targeting = false; return; }
    	        if (mouse.y >= game.viewportTop && mouse.y <= game.viewportTop+(game.viewportHeight||480)
    	            && !(sidebar.visible && mouse.x > sidebar.left)){
    	            var type = game.currentLevel.details.superweapon;
    	            game.superStrike(type, mouse.gameX/game.gridSize, mouse.gameY/game.gridSize);
    	            game.superState.targeting = false;
    	            game.superState.ready = false;
    	            game.superState.charge = 0;
    	            return;
    	        }
    	    }
    	    if (game.airState && game.airState.targeting){
    	        if (rightClick){ game.airState.targeting = false; return; }
    	        if (mouse.y >= game.viewportTop && mouse.y <= game.viewportTop+(game.viewportHeight||480)
    	            && !(sidebar.visible && mouse.x > sidebar.left)){
    	            airsupport.launch(mouse.gameX/game.gridSize, mouse.gameY/game.gridSize);
    	            game.airState.targeting = false;
    	            game.airState.ready = false;
    	            game.airState.charge = 0;
    	            return;
    	        }
    	    }
    	    
    	    if (game.messageVisible){
    	        if (mouse.x>= 290 && mouse.x<= 350 && mouse.y>=310 && mouse.y <= 325){
    	            game.messageVisible = false;
    	            return;
    	        }
    	    }
	        var selectedObject = mouse.checkOverObject();
	        if (rightClick){
	            this.clearSelection();
	            sidebar.repairMode = false;
	            sidebar.deployMode = false;
	            sidebar.sellMode = false;
	            return;
	        }	        
	        if (sidebar.repairMode){
	            if(selectedObject && selectedObject.team == game.currentLevel.team 
	                && (selectedObject.type=='building'||selectedObject.type=='turret') && (selectedObject.health < selectedObject.hitPoints)){
	                    // do repair
	                    //alert('repairing')
	                    selectedObject.repairing = true;
	                }
	        } else if (sidebar.deployMode){
                //if (buildings.canConstruct(sidebar.deployBuilding,mouse.gridX,mouse.gridY)){
                    var buildingType = buildings.types[sidebar.deployBuilding]||turrets.types[sidebar.deployBuilding];
            	    var grid = $.extend([],buildingType.gridShape);
            	    grid.push(grid[grid.length-1]);
            	    //grid.push(grid[1]);
            	    for (var y=0; y < grid.length; y++) {
            	       for (var x=0; x < grid[y].length; x++) {
            	          
            	           if(grid[y][x] == 1){
            	               //console.log("mouse.gridX+x"+(mouse.gridX+x)+"mouse.gridY+y:"+(mouse.gridY+y))
            	               if (mouse.gridY+y<0||mouse.gridY+y>=game.buildingObstructionGrid.length||mouse.gridX+x<0||mouse.gridX+x>= game.buildingObstructionGrid[mouse.gridY+y].length|| game.buildingObstructionGrid[mouse.gridY+y][mouse.gridX+x] == 1){
            	                   sounds.play('cannot_deploy_here');
            	                   return;
            	                }
                            }
            	       }
        	        }
                    sidebar.finishDeployingBuilding();                        
                //} else {
                //    sounds.play('cannot_deploy_here');
                //}
            } else if (sidebar.sellMode){
	            if(selectedObject && selectedObject.team == game.currentLevel.team 
	                && (selectedObject.type=='building'||selectedObject.type=='turret')){
	                    if (selectedObject.name=='refinery' && selectedObject.status=='unload'){
	                        game.units.push(vehicles.add({name:'harvester',team:selectedObject.team,x:selectedObject.x+0.5,
            	                y:selectedObject.y + 2,health:selectedObject.harvester.health,moveDirection:14,orders:{type:'guard'}}));
            	                selectedObject.harvester = null;       
	                    }
	                    selectedObject.status = 'sell';
	                    sounds.play('sell');
	                    sidebar.cash += selectedObject.cost/2;
	                }
	        } else if (!rightClick && !mouse.dragSelect){
    	        if (selectedObject){
    	            if(game.selectedUnits.length==1 && selectedObject.selected && selectedObject.team == game.currentLevel.team){
    	                if (selectedObject.name=='mcv'){
    	                    // check building deployment
    	                    this.clearSelection();                    
    	                    selectedObject.orders = {type:'build'};
    	                    //alert('put a building here')
    	                }
    	            } else if (game.selectedUnits.length == 1 && game.selectedUnits[0].name== 'harvester' 
        	                    && game.selectedUnits[0].team == game.currentLevel.team
        	                    && (selectedObject.name == 'tiberium'||selectedObject.name=='refinery') && !mouse.isOverFog) {
        	            //My team's harvester is selected alone
        	                if (selectedObject.name == 'tiberium') {
        	                    game.selectedUnits[0].orders = {type:'harvest',to:{x:selectedObject.x,y:selectedObject.y}};
        	                    sounds.play('vehicle_move');
        	                }
        	                if (selectedObject.name == 'refinery' && selectedObject.team == game.currentLevel.team){
        	                    game.selectedUnits[0].orders = {type:'harvest-return',to:selectedObject};
        	                    sounds.play('vehicle_move');
        	                }
        	        } else if(selectedObject.team == game.currentLevel.team){
    	                if(!ev.shiftKey){
    	                    this.clearSelection();
    	                }
                        this.selectItem(selectedObject,ev.shiftKey);
                    } else if(game.selectedAttackers.length>0 && selectedObject.name != 'tiberium' && !mouse.isOverFog){
                        for (var i = game.selectedAttackers.length - 1; i >= 0; i--){
                            if (game.selectedAttackers[i].primaryWeapon){
                                game.selectedAttackers[i].orders = {type:'attack',target:selectedObject}; 
                    	        sounds.play(game.selectedAttackers[i].type+'_move');
                            }
            	           
            	        };  
                    } else if (selectedObject.name == 'tiberium') {
                        if(game.selectedUnits.length>0){
            	            if(game.obstructionGrid[mouse.gridY] && game.obstructionGrid[mouse.gridY][mouse.gridX] == 1 && !mouse.isOverFog){
                                // Don't do anything
            	            } else {
            	                for (var i = game.selectedUnits.length - 1; i >= 0; i--){
                    	           game.selectedUnits[i].orders = {type:'move',to:{x:mouse.gridX,y:mouse.gridY}}; 
                    	           sounds.play(game.selectedUnits[i].type+'_move');
                    	        };
            	            }
                	    }
                    } else {
                        if(!ev.shiftKey){
    	                    this.clearSelection();
    	                }
                        this.selectItem(selectedObject,ev.shiftKey);   
                    }
    	        } else { // no object under mouse
        	        if(game.selectedUnits.length>0){
        	            if(game.obstructionGrid[mouse.gridY] && game.obstructionGrid[mouse.gridY][mouse.gridX] == 1 && !mouse.isOverFog){
                            // Don't do anything
        	            } else {
        	                for (var i = game.selectedUnits.length - 1; i >= 0; i--){
                	           game.selectedUnits[i].orders = {type:'move',to:{x:mouse.gridX,y:mouse.gridY}}; 
                	           sounds.play(game.selectedUnits[i].type+'_move');
                	        };
        	            }
            	    }
    	        }
    	    }
	    },
    	// ================= CAMPAIGN FLOW =================
    	// states: menu | select | briefmap | briefing | play | won | lost | complete
    	state:'menu',
    	faction:'gdi',
    	campaigns:{
    	    gdi:{
    	        label:'GDI CAMPAIGN',
    	        sub:'Global Defense Initiative',
    	        color:'#e8c060',
    	        ids:['gdi1','gdi2','gdi3','gdi4','gdi5','gdi6','gdi7'],
    	        mapPts:[[468,398],[150,330],[262,208],[420,148],[548,262],[540,96],[596,178]],
    	        epilogue:[
    	            'The Sarpedon Peninsula is under GDI control.',
    	            'Nod\'s raider fleet is rusting on the beaches, and the',
    	            'tiberium fields are feeding reconstruction, not war.',
    	            '',
    	            'Colonel Sarran\'s body was never found.',
    	            '',
    	            'Three days later, every screen in the region flickered',
    	            'with the same ten-second broadcast: a silver mask,',
    	            'and a single sentence about the past commanding',
    	            'the future.',
    	            '',
    	            'The war for Sarpedon is over.',
    	            'The Tiberium War has barely begun.'
    	        ],
    	        epiTag:'-  KANE LIVES  -'
    	    },
    	    nod:{
    	        label:'NOD CAMPAIGN',
    	        sub:'Brotherhood of Nod',
    	        color:'#ff5040',
    	        ids:['nod1','nod2','nod3','nod4','nod5','nod6','nod7'],
    	        mapPts:[[262,208],[150,330],[420,148],[468,398],[548,120],[110,362],[430,420]],
    	        epilogue:[
    	            'The peninsula belongs to the Brotherhood.',
    	            'Tiberium flows south in convoys that no one dares',
    	            'to count, and Colonel Sarran rules from the fortress',
    	            'the faithful now call Temple Gate.',
    	            '',
    	            'For a season, there is silence.',
    	            '',
    	            'Then, one grey morning, the watchers on the southern',
    	            'cliffs report gunboats on the horizon - and a single',
    	            'MCV coming ashore through the surf.',
    	            '',
    	            'GDI has arrived. Operation Silent Dawn has begun.'
    	        ],
    	        epiTag:'-  PEACE THROUGH POWER  -'
    	    }
    	},
    	levelIndex:0,
    	progress:{gdi:0,nod:0},
    	skirmishMode:false,
    	skirmishMap:0,
    	skirmishFaction:'gdi',
    	difficulty:'normal',
    	paused:false,
    	pausedDrawn:false,
    	stats:{built:0,lost:0,destroyed:0,t0:0},
    	briefChars:0,
    	blink:0,
    	menuRects:[],
    	ai:null,
    	tiberiumLoop:null,
    	statusLoop:null,
    	aiLoop:null,
    	currentIds:function(){ return game.campaigns[game.faction].ids; },
    	currentDetails:function(){
    	    if (game.skirmishMode){ return levels.levelDetails['skirmish']; }
    	    return levels.levelDetails[game.currentIds()[game.levelIndex]];
    	},
    start: function(){
        mouse.loadAllCursors();
        sounds.loadAll();
        overlay.loadAll();
        sidebar.load();
        mouse.listenEvents();
        fog.init();
        game.titleImage = sidebar.preloadImage('htitle.jpeg');
        game.theaterMap = sidebar.preloadImage('campaign/sarpedon-map.png');
        game.logoImage = sidebar.preloadImage('logo-icon.png');
        // Engine v2: precomputed FX sprites (built once, drawn many times)
        game.buildFxSprites();
    	    try {
    	        game.progress.gdi = Math.min(19, parseInt(localStorage.getItem('cncUnlocked_gdi')||localStorage.getItem('cncCampaignUnlocked')||'0',10)||0);
    	        game.progress.nod = Math.min(19, parseInt(localStorage.getItem('cncUnlocked_nod')||'0',10)||0);
    	        game.difficulty = localStorage.getItem('cncDifficulty')||'normal';
    	        if (!{easy:1,normal:1,hard:1}[game.difficulty]){ game.difficulty='normal'; }
    	    } catch(e){}
        game.state = 'menu';
        // Engine v3: presentation settings + replay library
        applySettings();
        try {
            var rl = JSON.parse(localStorage.getItem('osdReplays') || 'null');
            if (rl && typeof rl == 'object'){ game.replayList = rl; }
        } catch(e){}
        this.startLoop();
        fitDisplayCanvas();
    },
    	saveProgress:function(){
    	    try {
    	        localStorage.setItem('cncUnlocked_gdi',''+game.progress.gdi);
    	        localStorage.setItem('cncUnlocked_nod',''+game.progress.nod);
    	        localStorage.setItem('cncDifficulty',game.difficulty);
    	    } catch(e){}
    	},
    	startLevel: function(index){
    	    game.levelIndex = index;
    	    var id = game.skirmishMode ? 'skirmish' : game.currentIds()[index];
    	    var details = levels.levelDetails[id];
        // Engine v3: capture the seed BEFORE any level setup consumes randoms
        // (replays must re-enter the rng stream at exactly this point)
        game.tick = 0; game.aiClock = 0; game.statusClock = 0; game.tibClock = 0; game.tibGrown = 0;
        game.seed = rngState;              // battle is deterministic from here
        game.recording = [];
    	    
    	    // wipe the battlefield
    	    game.units = []; game.buildings = []; game.turrets = [];
    	    game.bullets = []; game.explosions = []; game.lasers = []; game.superFx = [];
    	    game.smoke = []; game.shakeT = 0;
    	    game.decals = []; game.debris = [];
    	    game.shoreCells = null;
    	    game.superState = {charge:0, need:(details.superweapon=='nuke'?140:120), ready:false, targeting:false};
    	    game.airState = {charge:0, need:75, ready:false, targeting:false};
    	    game.aiSuperState = {timer:0, launched:false};
    	    game.superBtnRect = null; game.airBtnRect = null;
    	    game.aircraft = [];
    	    var shipsSetup = details.setup.ships||[];
    	    game.selectedItems = []; game.selectedUnits = []; game.selectedAttackers = [];
    	    game.controlGroups = [];
    	    game.messageVisible = false;
    	    game.paused = false; game.pausedDrawn = false;
    	    sidebar.applyFaction(details.team);
    	    sidebar.leftButtons = []; sidebar.rightButtons = [];
    	    sidebar.leftButtonOffset = 0; sidebar.rightButtonOffset = 0;
    	    sidebar.visible = false;
    	    sidebar.repairMode = sidebar.sellMode = sidebar.deployMode = false;
    	    sidebar.deployBuilding = null;
    	    
    	    game.currentLevel = levels.load(id);
    	    game.overlay = game.currentLevel.overlay;
    // shoreline cells for the water shimmer + water mask for the animated surface
    game.shoreCells = [];
    var mg = game.currentLevel.mapGrid;
    game.currentLevel.waterMask = [];
    for (var sy=0; sy<31; sy++){
        var row = [];
        game.currentLevel.waterMask[sy] = row;
        for (var sx=0; sx<31; sx++){
            if (mg[sy] && mg[sy][sx]=='water'){
                row[sx] = true;
                var landAdj = false;
                if (sy>0 && (!mg[sy-1] || mg[sy-1][sx]!='water')) landAdj = true;
                if (!landAdj && sy<30 && (!mg[sy+1] || mg[sy+1][sx]!='water')) landAdj = true;
                if (!landAdj && sx>0 && mg[sy][sx-1]!='water') landAdj = true;
                if (!landAdj && sx<30 && mg[sy][sx+1]!='water') landAdj = true;
                if (landAdj){ game.shoreCells.push({x:sx, y:sy, h:Math.random()*6}); }
            }
        }
    }
    fog.init();
    	    game.viewportX = details.viewport.x;
    	    game.viewportY = details.viewport.y;
    	    
    	    // deep-copy the scripted setup so retries start clean
    	    var setup = JSON.parse(JSON.stringify(details.setup));
    	    for (var i=0;i<setup.buildings.length;i++){ game.buildings.push(buildings.add(setup.buildings[i])); }
    	    for (var i=0;i<setup.turrets.length;i++){ game.turrets.push(turrets.add(setup.turrets[i])); }
    	    for (var i=0;i<setup.units.length;i++){ game.units.push(vehicles.add(setup.units[i])); }
    	    var inf = setup.infantry||[];
    	    for (var i=0;i<inf.length;i++){ game.units.push(infantry.add(inf[i])); }
    	    for (var i=0;i<shipsSetup.length;i++){ game.units.push(ships.add(JSON.parse(JSON.stringify(shipsSetup[i])))); }
	    // Engine v3: planted naval mines (enemy minefields on navy maps)
	    var minesSetup = details.setup.mines||[];
	    for (var mi=0;mi<minesSetup.length;mi++){ game.units.push(vehicles.add(JSON.parse(JSON.stringify(minesSetup[mi])))); }
    	    
    	    // dev sanity: flag mobile units placed on blocked terrain
    	    // (ridge turrets/structures are intentional, per the original layout)
    	    if (window.console && console.warn){
    	        var og = game.currentLevel.obstructionGrid;
    	        var blocked = function(x,y){ return !og[y] || og[y][x] === undefined || og[y][x] == 1; };
    	        for (var i=0;i<game.units.length;i++){
    	            var uu = game.units[i];
    	            if (uu.isShip) continue;
    	            if (blocked(Math.floor(uu.x),Math.floor(uu.y))){ console.warn('SETUP-BLOCKED',id,uu.name,uu.x,uu.y); }
    	        }
    	    }
    	    
    	    // per-level AI, scaled by difficulty
    	    var ai = $.extend({waveTimer:0,started:false},JSON.parse(JSON.stringify(details.ai)));
    	    var d = {easy:{c:0.6,i:0.6,w:1.4,f:-2,cash:1000},
    	             normal:{c:1,i:1,w:1,f:0,cash:0},
    	             hard:{c:1.5,i:1.5,w:0.75,f:3,cash:0}}[game.difficulty];
    	    ai.credits = Math.round(ai.credits*d.c);
    	    ai.income = Math.max(1,Math.round(ai.income*d.i));
    	    ai.waveDelay = Math.round(ai.waveDelay*d.w);
    	    ai.waveInterval = Math.round(ai.waveInterval*d.w);
    	    ai.maxForce = Math.max(2,ai.maxForce + d.f);
    	    game.ai = ai;
    	    sidebar.cash += d.cash;
    	    
    	    game.stats = {built:0,lost:0,destroyed:0,t0:0};
    	    game.briefChars = 0;
    	    if (game.skirmishMode){
    	        game.state = 'briefing';
    	    } else if (index == 0){
    	        // campaign opening cutscene
    	        game.cutscene = {key:game.faction+'-intro', t:0, next:'briefmap'};
    	        game.state = 'cutscene';
    	    } else {
    	        game.state = 'briefmap';
    	    }
    	    
    	    if (game.tiberiumLoop) clearInterval(game.tiberiumLoop);
    	    if (game.statusLoop) clearInterval(game.statusLoop);
    	    if (game.aiLoop) clearInterval(game.aiLoop);
        // Engine v3: periodic work runs on the tick clock (deterministic for
        // replays) instead of wall-clock setInterval.
        game.tiberiumLoop = game.statusLoop = game.aiLoop = null;
        game.startWipe();
    	},
    	startSkirmish:function(){
    	    game.skirmishMode = true;
    	    game.faction = game.skirmishFaction;
    	    // Engine v3: capture the seed before layout generation (replay determinism)
	    game.skirmishSeed = rngState;
	    levels.levelDetails['skirmish'] = makeSkirmish(game.skirmishMap, game.skirmishFaction, game.scudMode, game.skirmishSeed);
    	    game.startLevel(0);
    	},
    	stopLoops:function(){
    	    clearInterval(game.statusLoop);
    	    clearInterval(game.tiberiumLoop);
    	    clearInterval(game.aiLoop);
    	},
    	quitToMenu:function(){
    	    game.stopLoops();
    	    game.paused = false;
    	    game.messageVisible = false;
    	    music.play('menu');
    	    sidebar.repairMode = sidebar.sellMode = sidebar.deployMode = false;
    	    game.skirmishMode = false;
    	    game.state = 'menu';
    	},
    onWin:function(){
        game.state = 'won';
        sounds.play('mission_accomplished');
        if (!game.skirmishMode && game.levelIndex+1 > game.progress[game.faction]){
            game.progress[game.faction] = Math.min(19, game.levelIndex+1);
            game.saveProgress();
        }
        game.replaySave();
        game.startWipe();
        game.stopLoops();
    },
    onLose:function(){
        game.state = 'lost';
        sounds.play('mission_failure');
        game.replaySave();
        game.startWipe();
        game.stopLoops();
    },
    screenClick:function(){
        var st = game.state;
        if (st=='cutscene'){
            game.state = game.cutscene.next;
            if (game.state == 'complete'){ music.play('menu'); }
            return;
        }
        if (st=='settings' || st=='editor' || st=='replay'){
            game.utilityClick(st);
            return;
        }
    	    if (st=='skirmish'){
    	        for (var i=0;i<game.menuRects.length;i++){
    	            var r = game.menuRects[i];
    	            if (mouse.x>=r.x && mouse.x<=r.x+r.w && mouse.y>=r.y && mouse.y<=r.y+r.h){
    	                sounds.play('button');
                if (r.kind=='map'){ game.skirmishMap = (game.skirmishMap + r.dir + SKIRMISH_MAPS.length) % SKIRMISH_MAPS.length; }
                if (r.kind=='fact'){ game.skirmishFaction = game.skirmishFaction=='gdi' ? 'nod' : 'gdi'; }
                if (r.kind=='scud'){ game.scudMode = !game.scudMode; }
                if (r.kind=='diff'){ game.difficulty = {easy:'normal',normal:'hard',hard:'easy'}[game.difficulty]; game.saveProgress(); }
                if (r.kind=='launch'){ game.startSkirmish(); }
                if (r.kind=='back'){ game.state='menu'; }
    	                return;
    	            }
    	        }
    	        return;
    	    }
    	    if (st=='menu' || st=='select'){
    	        music.play('menu');
    	        for (var i=0;i<game.menuRects.length;i++){
    	            var r = game.menuRects[i];
    	            if (mouse.x>=r.x && mouse.x<=r.x+r.w && mouse.y>=r.y && mouse.y<=r.y+r.h){
                if (r.kind=='faction'){ sounds.play('button'); game.faction = r.team; game.state='select'; return; }
                if (r.kind=='skirmish'){ sounds.play('button'); game.state='skirmish'; return; }
                if (r.kind=='settings'){ sounds.play('button'); game.state='settings'; return; }
                if (r.kind=='editor'){ sounds.play('button'); game.state='editor'; return; }
                if (r.kind=='replay'){ sounds.play('button'); game.state='replay'; return; }
    	                if (r.kind=='diff'){
    	                    sounds.play('button');
    	                    game.difficulty = {easy:'normal',normal:'hard',hard:'easy'}[game.difficulty];
    	                    game.saveProgress(); return;
    	                }
    	                if (r.kind=='back'){ sounds.play('button'); game.state='menu'; return; }
    	                if (r.kind=='mission' && r.index <= game.progress[game.faction]){
    	                    sounds.play('button'); game.startLevel(r.index); return;
    	                }
    	            }
    	        }
    	    } else if (st=='briefmap'){
    	        sounds.play('button');
    	        game.state = 'briefing';
    	    } else if (st=='briefing'){
    	        var d = game.currentDetails();
    	        var total = 0;
    	        for (var i=0;i<d.briefing.length;i++){ total += d.briefing[i].length; }
        if (game.briefChars < total){ game.briefChars = total; return; }
        game.state = 'play';
    	        game.stats.t0 = new Date().getTime();
    	        music.play(game.faction);
    	        sounds.play('reinforcements_have_arrived');
    	        game.displayMessage('\n'+d.objective);
    	    } else if (st=='won'){
    	        sounds.play('button');
    	        if (game.skirmishMode){
    	            game.skirmishMode = false;
    	            music.play('menu');
    	            game.state = 'menu';
    	        } else if (game.levelIndex+1 < game.currentIds().length){
    	            game.startLevel(game.levelIndex+1);
    	        } else {
    	            game.cutscene = {key:game.faction+'-finale', t:0, next:'complete'};
    	            game.state = 'cutscene';
    	        }
    	    } else if (st=='lost'){
    	        sounds.play('button');
    	        game.startLevel(game.levelIndex);
    	    } else if (st=='complete'){
    	        game.state = 'menu';
    	    }
    	},
    // ================= ENGINE v3: WIPE, GROWTH, REPLAYS, INFO CARD =================
    startWipe:function(){ this.wipe = {t:0, dur:26}; },
    drawWipe:function(){
        var w = this.wipe;
        if (!w) return;
        if (this.step){
            w.t++;
            if (w.t > w.dur){ this.wipe = null; return; }
        }
        var half = w.dur/2;
        var a = w.t < half ? w.t/half : (w.dur - w.t)/half;
        context.fillStyle = 'rgba(0,0,0,' + (0.92*a).toFixed(3) + ')';
        context.fillRect(0, 0, LOGIC_W, LOGIC_H);
    },
    tiberiumGrowth:function(){
        // Engine v3: tiberium regrows and slowly spreads to neighbouring land
        // (the base game advanced one stage per 20 minutes).
        this.tibClock++;
        if (this.tibClock % 10 == 0){
            for (var t=0; t<8; t++){
                var gi = Math.floor(Math.random()*this.overlay.length);
                var go = this.overlay[gi];
                if (go && go.name=='tiberium' && go.stage < 11){ go.stage++; break; }
            }
        }
        if (this.tibClock % 120 == 0 && this.tibGrown < 12){
            var mg = this.currentLevel ? this.currentLevel.mapGrid : null;
            if (!mg) return;
            for (var a=0; a<24; a++){
                var si = Math.floor(Math.random()*this.overlay.length);
                var src = this.overlay[si];
                if (!src || src.name != 'tiberium') continue;
                var nx = src.x + Math.floor(Math.random()*3) - 1;
                var ny = src.y + Math.floor(Math.random()*3) - 1;
                if (nx<0 || ny<0 || nx>30 || ny>30) continue;
                var cell = mg[ny] ? mg[ny][nx] : undefined;
                if (cell == 'water' || cell == 'mountain') continue;
                var taken = false;
                for (var j=0; j<this.overlay.length; j++){
                    if (this.overlay[j].name=='tiberium' && this.overlay[j].x==nx && this.overlay[j].y==ny){ taken = true; break; }
                }
                if (taken) continue;
                this.overlay.push(overlay.add({name:'tiberium', x:nx, y:ny, stage:0}));
                this.tibGrown++;
                break;
            }
        }
    },
    // ---- replays: raw input stream replayed on the same seeded battle ----
    replayClick:function(btn, x, y){
        mouse.x = x; mouse.y = y;
        mouse.insideCanvas = true;
        mouse.gameX = x + game.viewportX - game.viewportLeft;
        mouse.gameY = y + game.viewportY - game.viewportTop;
        mouse.gridX = Math.floor(mouse.gameX / game.gridSize);
        mouse.gridY = Math.floor(mouse.gameY / game.gridSize);
        mouse.isOverFog = fog.isOver(mouse.gameX, mouse.gameY);
        var ev = {pageX:x, pageY:y, which: btn==2 ? 3 : 1, preventDefault:function(){}, stopPropagation:function(){}};
        mouse.click(ev, btn==2);
    },
    replaySave:function(){
        if (this.replay) return;    // never re-save a battle being watched
        var rec = this.recording;
        if (!rec) return;   // zero-click (pure seed) battles are valid replays
        var d = this.currentDetails();
        var entry = {
            title: d ? d.title : 'BATTLE',
            date: new Date().toISOString().slice(0,16).replace('T',' '),
            seed: this.seed,
            skirmish: !!this.skirmishMode,
            skirmishMap: this.skirmishMode ? this.skirmishMap : 0,
            skirmishSeed: this.skirmishMode ? this.skirmishSeed : 0,
            scudMode: this.skirmishMode ? !!this.scudMode : false,
            faction: this.faction,
            levelId: this.skirmishMode ? 'skirmish' : this.currentIds()[this.levelIndex],
            clicks: rec
        };
        try {
            this.replayList.unshift(entry);
            if (this.replayList.length > 12) this.replayList.pop();
            localStorage.setItem('osdReplays', JSON.stringify(this.replayList));
            this.displayMessage('REPLAY SAVED TO LIBRARY', true);
        } catch(e){}
    },
    replayPlay:function(idx){
        var r = this.replayList[idx];
        if (!r){ return; }
        if (!r.clicks){ r.clicks = []; }
        game.closeOverlay();
        this.faction = r.faction;
        this.skirmishMode = !!r.skirmish;
        if (r.skirmish){
            this.skirmishMap = r.skirmishMap || 0;
            this.scudMode = !!r.scudMode;
            levels.levelDetails['skirmish'] = makeSkirmish(this.skirmishMap, this.faction, this.scudMode, r.skirmishSeed || 1);
        } else {
            var sp = null;
            for (var i=0; i<OPS.length; i++){ if (OPS[i].id == r.levelId){ sp = OPS[i]; break; } }
            if (sp){ levels.levelDetails[r.levelId] = generateOp(sp, specSeed(r.levelId)); }
        }
        rngState = (r.seed >>> 0) || 1;   // restore the exact recorded state
        this.replay = {clicks: r.clicks, idx: 0};
        if (r.skirmish){
            this.startLevel(0);
        } else {
            var li = this.currentIds().indexOf(r.levelId);
            this.startLevel(li < 0 ? 0 : li);
        }
        this.state = 'play';    // skip the briefing so the click clock aligns
        if (!this.stats) this.stats = {};
        this.stats.t0 = new Date().getTime();
        this.startWipe();
    },
    replayExport:function(idx){
        var r = this.replayList[idx];
        if (!r) return;
        try {
            var blob = new Blob([JSON.stringify(r, null, 1)], {type:'application/json'});
            var a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = 'osd-replay-' + String(r.title||'battle').replace(/[^a-z0-9-]/gi,'_').toLowerCase() + '.json';
            a.click();
        } catch(e){}
    },
    replayImport:function(){
        var inp = document.createElement('input');
        inp.type = 'file'; inp.accept = '.json,application/json';
        inp.onchange = function(){
            var f = inp.files && inp.files[0];
            if (!f) return;
            var rd = new FileReader();
            rd.onload = function(){
                try {
                    var r = JSON.parse(String(rd.result));
                    if (!r || !r.clicks || !r.seed) throw new Error('bad replay file');
                    game.replayList.unshift(r);
                    if (game.replayList.length > 12) game.replayList.pop();
                    try { localStorage.setItem('osdReplays', JSON.stringify(game.replayList)); } catch(e2){}
                    game.displayMessage('REPLAY IMPORTED', true);
                } catch(e){ game.displayMessage('IMPORT FAILED: ' + e.message, true); }
            };
            rd.readAsText(f);
        };
        inp.click();
    },
    // ---- DOM overlay helpers (no server, works from file://) ----
    domOverlay:function(buildFn){
        game.closeOverlay();
        var div = document.createElement('div');
        div.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;background:rgba(0,0,0,0.78);z-index:9999;box-sizing:border-box;';
        buildFn(div);
        document.body.appendChild(div);
        game.overlayEl = div;
    },
    closeOverlay:function(){
        if (this.overlayEl && this.overlayEl.parentNode){ this.overlayEl.parentNode.removeChild(this.overlayEl); }
        this.overlayEl = null;
    },
    // ---- settings screen ----
    drawSettingsScreen:function(){
        var W = LOGIC_W, H = LOGIC_H;
        context.fillStyle = 'black'; context.fillRect(0,0,W,H);
        context.textAlign = 'center';
        context.fillStyle = '#e8c060'; context.font = '24px "Command and Conquer"';
        context.fillText('SETTINGS', W/2, 56);
        context.fillStyle = '#888'; context.font = '11px Arial';
        context.fillText('changes apply immediately and are saved in this browser', W/2, 76);
        game.menuRects = [];
        var rows = [
            {k:'scale', label:'RENDER SCALE', val: gameSettings.scale=='auto' ? 'AUTO (' + Math.min(window.devicePixelRatio||1,2) + 'x)' : gameSettings.scale + 'x'},
            {k:'ambient', label:'AMBIENT LIGHTING', val: gameSettings.ambient ? 'ON' : 'OFF'},
            {k:'water', label:'ANIMATED WATER', val: gameSettings.water ? 'ON' : 'OFF'},
            {k:'shadows', label:'UNIT SHADOWS', val: gameSettings.shadows ? 'ON' : 'OFF'},
            {k:'fx', label:'FX QUALITY', val: gameSettings.fx.toUpperCase()},
            {k:'contrast', label:'HIGH-CONTRAST SELECTION', val: gameSettings.contrast ? 'ON' : 'OFF'}
        ];
        for (var i=0; i<rows.length; i++){
            var y = 108 + i*44;
            game.menuRects.push({x:W/2-190, y:y-18, w:380, h:36, kind:'setrow', key:rows[i].k});
            context.strokeStyle = '#556'; context.strokeRect(W/2-190, y-18, 380, 36);
            context.fillStyle = '#ccc'; context.font = '14px "Command and Conquer"';
            context.textAlign = 'left';
            context.fillText(rows[i].label, W/2-178, y+4);
            context.textAlign = 'right';
            context.fillStyle = '#8fd0ff';
            context.fillText(rows[i].val, W/2+178, y+4);
            context.textAlign = 'center';
        }
        game.menuRects.push({x:W/2-70, y:440, w:140, h:32, kind:'setback'});
        context.strokeStyle = '#556'; context.strokeRect(W/2-70, 440, 140, 32);
        context.fillStyle = '#aaa'; context.font = '14px "Command and Conquer"';
        context.fillText('BACK', W/2, 461);
    },
    // ---- mission editor ----
    editorSpecs:function(){
        var out = [];
        for (var i=0; i<OPS.length; i++){ if (OPS[i].faction == this.editorFaction) out.push(OPS[i]); }
        return out;
    },
    playSpec:function(sp){
        game.closeOverlay();
        this.faction = sp.faction;
        this.skirmishMode = true;
        this.scudMode = false;
        levels.levelDetails['skirmish'] = generateOp(sp, specSeed(sp.id));
        this.startLevel(0);
    },
    editorRecompile:function(sp){
        levels.levelDetails[sp.id] = generateOp(sp, specSeed(sp.id));
    },
    drawEditorScreen:function(){
        var W = LOGIC_W, H = LOGIC_H;
        context.fillStyle = 'black'; context.fillRect(0,0,W,H);
        context.textAlign = 'center';
        context.fillStyle = '#e8c060'; context.font = '22px "Command and Conquer"';
        context.fillText('MISSION EDITOR', W/2, 44);
        context.fillStyle = '#777'; context.font = '10px Arial';
        context.fillText('Act II operations are compact specs - edit, test, export and import them as JSON', W/2, 62);
        game.menuRects = [];
        // faction tabs
        var fts = ['gdi','nod'];
        for (var fi=0; fi<2; fi++){
            var fx = 24 + fi*112;
            game.menuRects.push({x:fx, y:74, w:104, h:22, kind:'efac', team:fts[fi]});
            context.strokeStyle = this.editorFaction==fts[fi] ? this.campaigns[fts[fi]].color : '#556';
            context.strokeRect(fx, 74, 104, 22);
            context.fillStyle = this.editorFaction==fts[fi] ? this.campaigns[fts[fi]].color : '#888';
            context.font = '12px "Command and Conquer"';
            context.fillText(fts[fi].toUpperCase(), fx+52, 89);
        }
        // spec list (left)
        var specs = this.editorSpecs();
        if (this.editorIndex >= specs.length) this.editorIndex = 0;
        for (var i=0; i<specs.length; i++){
            var y = 118 + i*16;
            game.menuRects.push({x:24, y:y-11, w:220, h:14, kind:'esel', idx:i});
            var sel = i == this.editorIndex;
            context.strokeStyle = sel ? '#e8c060' : '#334';
            context.strokeRect(24, y-11, 220, 14);
            if (sel){ context.fillStyle = 'rgba(232,192,96,0.12)'; context.fillRect(25, y-10, 218, 12); }
            context.textAlign = 'left';
            context.fillStyle = sel ? '#e8c060' : '#999';
            context.font = '10px "Command and Conquer"';
            context.fillText((i+1)+'. ' + specs[i].t, 30, y);
            context.textAlign = 'center';
        }
        // edit panel (right)
        var sp = specs[this.editorIndex];
        context.strokeStyle = '#556'; context.strokeRect(258, 100, 362, 330);
        context.textAlign = 'left';
        context.fillStyle = '#8fd0ff'; context.font = '13px "Command and Conquer"';
        context.fillText(sp.id.toUpperCase() + '  -  ACT II OPERATION', 270, 118);
        var fields = [
            {k:'map', label:'MAP', val: (sp.map+1) + ' - ' + (SKIRMISH_MAPS[sp.map] ? SKIRMISH_MAPS[sp.map].label : '')},
            {k:'side', label:'START SIDE', val: sp.side ? 'EAST' : 'WEST'},
            {k:'tier', label:'ENEMY TIER', val: '' + sp.tier},
            {k:'navy', label:'NAVY', val: sp.navy ? ('' + sp.navy) : 'NONE'},
            {k:'amb', label:'WEATHER', val: sp.amb ? String(sp.amb).toUpperCase() : 'CLEAR'}
        ];
        for (var f=0; f<fields.length; f++){
            var fy = 140 + f*24;
            game.menuRects.push({x:270, y:fy-14, w:338, h:20, kind:'efield', key:fields[f].k});
            context.fillStyle = '#999'; context.font = '11px "Command and Conquer"';
            context.fillText(fields[f].label, 278, fy);
            context.textAlign = 'right';
            context.fillStyle = '#e8c060';
            context.fillText(fields[f].val + '  >', 600, fy);
            context.textAlign = 'left';
        }
        context.fillStyle = '#777'; context.font = '9px Arial';
        var ob = String(sp.obj).split('\\n');
        context.fillText(ob[0] || '', 270, 268);
        context.fillText(ob[1] || '', 270, 280);
        // action buttons
        var acts = [
            {kind:'eimport', label:'IMPORT JSON', x:270, y:300},
            {kind:'edup', label:'DUPLICATE', x:448, y:300},
            {kind:'etext', label:'EDIT TEXT', x:270, y:332},
            {kind:'eexport', label:'EXPORT JSON', x:448, y:332},
            {kind:'edel', label:'DELETE', x:270, y:364, danger:true}
        ];
        for (var b=0; b<acts.length; b++){
            var ab = acts[b];
            game.menuRects.push({x:ab.x, y:ab.y, w:178, h:24, kind:ab.kind});
            context.strokeStyle = ab.danger ? '#633' : '#556';
            context.strokeRect(ab.x, ab.y, 178, 24);
            context.fillStyle = ab.danger ? '#c66' : '#ccc';
            context.font = '11px "Command and Conquer"';
            context.fillText(ab.label, ab.x+89, ab.y+15);
        }
        game.menuRects.push({x:270, y:400, w:300, h:34, kind:'etest'});
        context.strokeStyle = '#3a6a3a'; context.strokeRect(270, 400, 300, 34);
        context.fillStyle = '#7fdc7f'; context.font = '14px "Command and Conquer"';
        context.fillText('TEST MISSION', 420, 422);
        game.menuRects.push({x:578, y:400, w:42, h:34, kind:'eback'});
        context.strokeStyle = '#556'; context.strokeRect(578, 400, 42, 34);
        context.fillStyle = '#aaa'; context.font = '12px "Command and Conquer"';
        context.fillText('<', 599, 421);
        context.fillStyle = '#666'; context.font = '10px Arial';
        context.fillText('Specs recompile instantly - the campaign list and this editor stay in sync.', W/2, 452);
    },
    // ---- replay library screen ----
    drawReplayScreen:function(){
        var W = LOGIC_W, H = LOGIC_H;
        context.fillStyle = 'black'; context.fillRect(0,0,W,H);
        context.textAlign = 'center';
        context.fillStyle = '#e8c060'; context.font = '24px "Command and Conquer"';
        context.fillText('REPLAYS', W/2, 52);
        context.fillStyle = '#888'; context.font = '10px Arial';
        context.fillText('battles are recorded automatically and re-run from the recorded seed + click stream', W/2, 70);
        game.menuRects = [];
        var list = this.replayList;
        if (!list.length){
            context.fillStyle = '#666'; context.font = '12px Arial';
            context.fillText('No replays yet - win or lose a battle to record one.', W/2, 190);
        }
        for (var i=0; i<Math.min(list.length, 10); i++){
            var r = list[i];
            var y = 108 + i*36;
            game.menuRects.push({x:24, y:y-16, w:396, h:30, kind:'rplay', idx:i});
            game.menuRects.push({x:428, y:y-16, w:96, h:30, kind:'rexport', idx:i});
            game.menuRects.push({x:532, y:y-16, w:88, h:30, kind:'rdelete', idx:i});
            context.strokeStyle = '#556';
            context.strokeRect(24, y-16, 396, 30);
            context.strokeRect(428, y-16, 96, 30);
            context.strokeRect(532, y-16, 88, 30);
            context.textAlign = 'left';
            context.fillStyle = '#ccc'; context.font = '12px "Command and Conquer"';
            context.fillText((i+1)+'. ' + (r.title||'BATTLE'), 34, y);
            context.fillStyle = '#777'; context.font = '9px Arial';
            context.fillText(r.date + '  -  ' + r.faction.toUpperCase() + (r.scudMode ? ' (vs SCUD)' : '') + '  -  ' + (r.clicks?r.clicks.length:0) + ' inputs', 34, y+10);
            context.textAlign = 'center';
            context.fillStyle = '#7fdc7f'; context.font = '11px "Command and Conquer"';
            context.fillText('PLAY', 476, y);
            context.fillStyle = '#8fd0ff';
            context.fillText('SAVE', 576, y);
            context.fillStyle = '#c66';
            context.fillText('DEL', 576, y+11);
        }
        game.menuRects.push({x:W/2-160, y:452, w:150, h:32, kind:'rimport'});
        game.menuRects.push({x:W/2+10, y:452, w:150, h:32, kind:'rback'});
        context.strokeStyle = '#556';
        context.strokeRect(W/2-160, 452, 150, 32);
        context.strokeRect(W/2+10, 452, 150, 32);
        context.fillStyle = '#ccc'; context.font = '13px "Command and Conquer"';
        context.fillText('IMPORT .json', W/2-85, 473);
        context.fillText('BACK', W/2+85, 473);
    },
    // ---- utility screen clicks ----
    utilityClick:function(st){
        for (var i=0; i<game.menuRects.length; i++){
            var r = game.menuRects[i];
            if (mouse.x>=r.x && mouse.x<=r.x+r.w && mouse.y>=r.y && mouse.y<=r.y+r.h){
                sounds.play('button');
                var s = gameSettings;
                if (r.kind == 'setrow'){
                    var k = r.key;
                    if (k == 'scale'){ s.scale = s.scale=='auto' ? '1' : s.scale=='1' ? '2' : 'auto'; }
                    else if (k == 'fx'){ s.fx = s.fx=='low' ? 'med' : s.fx=='med' ? 'high' : 'low'; }
                    else { s[k] = !s[k]; }
                    try { localStorage.setItem('osdSettings', JSON.stringify(s)); } catch(e){}
                    applySettings();
                    return;
                }
                if (r.kind == 'setback'){ game.state = 'menu'; return; }
                if (st == 'editor'){
                    var specs = game.editorSpecs();
                    if (r.kind == 'efac'){
                        game.editorFaction = r.team; game.editorIndex = 0;
                    } else if (r.kind == 'esel'){
                        game.editorIndex = r.idx;
                    } else if (r.kind == 'efield'){
                        var sp = specs[game.editorIndex];
                        if (sp){
                            var k2 = r.key;
                            if (k2 == 'map'){ sp.map = (sp.map + 1) % SKIRMISH_MAPS.length; }
                            else if (k2 == 'side'){ sp.side = sp.side ? 0 : 1; }
                            else if (k2 == 'tier'){ sp.tier = sp.tier >= 4 ? 1 : sp.tier + 1; }
                            else if (k2 == 'navy'){ sp.navy = sp.navy >= 2 ? 0 : sp.navy + 1; }
                            else if (k2 == 'amb'){
                                var amps = [null, 'dusk', 'night', 'rain'];
                                sp.amb = amps[(amps.indexOf(sp.amb)+1) % amps.length];
                            }
                            game.editorRecompile(sp);
                        }
                    } else if (r.kind == 'etest'){
                        if (specs[game.editorIndex]){ game.playSpec(specs[game.editorIndex]); }
                    } else if (r.kind == 'etext'){
                        var sp2 = specs[game.editorIndex];
                        if (sp2){
                            game.domOverlay(function(div){
                                div.innerHTML = '<div style="margin:70px auto;width:520px;background:#111;border:1px solid #556;padding:16px;color:#ccc;font:12px Arial;">' +
                                    '<div style="margin-bottom:10px;font-size:14px;color:#e8c060;">MISSION TEXT - ' + sp2.id.toUpperCase() + '</div>' +
                                    'TITLE<br><input id="osd-t" style="width:100%;box-sizing:border-box;background:#000;color:#fff;border:1px solid #556;padding:4px;" value="' + String(sp2.t).replace(/"/g,'&quot;') + '"><br><br>' +
                                    'OBJECTIVE<br><textarea id="osd-o" rows="4" style="width:100%;box-sizing:border-box;background:#000;color:#fff;border:1px solid #556;">' + String(sp2.obj).replace(/</g,'&lt;') + '</textarea><br><br>' +
                                    '<button id="osd-ok" style="margin-right:8px;padding:4px 18px;">OK</button><button id="osd-cancel" style="padding:4px 18px;">CANCEL</button></div>';
                                div.querySelector('#osd-cancel').onclick = function(){ game.closeOverlay(); };
                                div.querySelector('#osd-ok').onclick = function(){
                                    sp2.t = div.querySelector('#osd-t').value || sp2.t;
                                    sp2.obj = div.querySelector('#osd-o').value || sp2.obj;
                                    game.editorRecompile(sp2);
                                    game.closeOverlay();
                                };
                            });
                        }
                    } else if (r.kind == 'eexport'){
                        game.domOverlay(function(div){
                            var ta = document.createElement('textarea');
                            ta.style.cssText = 'margin:30px auto;display:block;width:520px;height:300px;background:#000;color:#8f8;border:1px solid #556;font:10px monospace;';
                            ta.value = JSON.stringify(OPS, null, 1);
                            var btns = document.createElement('div');
                            btns.style.cssText = 'text-align:center;margin-bottom:24px;';
                            btns.innerHTML = '<a id="osd-dl" style="color:#8fd0ff;margin-right:16px;">DOWNLOAD .json</a><button id="osd-close2" style="padding:4px 18px;">CLOSE</button>';
                            div.appendChild(ta); div.appendChild(btns);
                            ta.onclick = function(){ ta.select(); };
                            btns.querySelector('#osd-close2').onclick = function(){ game.closeOverlay(); };
                            btns.querySelector('#osd-dl').onclick = function(){
                                var blob = new Blob([ta.value], {type:'application/json'});
                                var a = document.createElement('a');
                                a.href = URL.createObjectURL(blob);
                                a.download = 'operation-silent-dawn-missions.json';
                                a.click();
                            };
                        });
                    } else if (r.kind == 'eimport'){
                        var inp = document.createElement('input');
                        inp.type = 'file'; inp.accept = '.json,application/json';
                        inp.onchange = function(){
                            var f = inp.files && inp.files[0];
                            if (!f) return;
                            var rd = new FileReader();
                            rd.onload = function(){
                                try {
                                    var data = JSON.parse(String(rd.result));
                                    if (!data || data.length < 8) throw new Error('expected a mission spec array');
                                    for (var vi=0; vi<data.length; vi++){
                                        if (!data[vi].id || !data[vi].faction || !data[vi].t) throw new Error('bad entry ' + vi);
                                    }
                                    OPS = data;
                                    for (var vj=0; vj<OPS.length; vj++){
                                        levels.levelDetails[OPS[vj].id] = generateOp(OPS[vj], specSeed(OPS[vj].id));
                                    }
                                    game.editorIndex = 0;
                                    game.displayMessage('MISSIONS IMPORTED', true);
                                } catch(e){ game.displayMessage('IMPORT FAILED: ' + e.message, true); }
                            };
                            rd.readAsText(f);
                        };
                        inp.click();
                    } else if (r.kind == 'edup'){
                        var sp3 = specs[game.editorIndex];
                        if (sp3){
                            var copy = JSON.parse(JSON.stringify(sp3));
                            var maxN = 0;
                            for (var di=0; di<OPS.length; di++){
                                var dm = String(OPS[di].id).match(/(\d+)$/);
                                if (OPS[di].faction == sp3.faction && dm){ maxN = Math.max(maxN, +dm[1]); }
                            }
                            copy.id = sp3.faction + (maxN + 1);
                            OPS.splice(OPS.indexOf(sp3) + 1, 0, copy);
                            var cids = game.campaigns[sp3.faction].ids;
                            if (cids.length < 20){ cids.push(copy.id); }
                            game.editorRecompile(copy);
                            game.editorIndex++;
                        }
                    } else if (r.kind == 'edel'){
                        var sp4 = specs[game.editorIndex];
                        if (sp4 && sp4 && specs.length > 1){
                            var cids2 = game.campaigns[sp4.faction].ids;
                            var ii = cids2.indexOf(sp4.id);
                            if (ii >= 0) cids2.splice(ii, 1);
                            delete levels.levelDetails[sp4.id];
                            OPS.splice(OPS.indexOf(sp4), 1);
                            if (game.editorIndex >= game.editorSpecs().length) game.editorIndex = 0;
                        }
                    } else if (r.kind == 'eback'){
                        game.state = 'menu';
                    }
                    return;
                }
                if (st == 'replay'){
                    if (r.kind == 'rplay'){ game.replayPlay(r.idx); }
                    else if (r.kind == 'rexport'){ game.replayExport(r.idx); }
                    else if (r.kind == 'rdelete'){
                        game.replayList.splice(r.idx, 1);
                        try { localStorage.setItem('osdReplays', JSON.stringify(game.replayList)); } catch(e){}
                    }
                    else if (r.kind == 'rimport'){ game.replayImport(); }
                    else if (r.kind == 'rback'){ game.state = 'menu'; }
                    return;
                }
            }
        }
    },
    // ---- selected unit info card ----
    drawInfoCard:function(){
        var n = this.selectedUnits.length;
        if (!n) return;
        var u = this.selectedUnits[0];
        var x = 6, y = LOGIC_H - 82, w = 210, h = 72;
        context.fillStyle = 'rgba(0,0,0,0.72)';
        context.fillRect(x, y, w, h);
        context.strokeStyle = u.team == this.currentLevel.team ? '#7fdc7f' : '#ff5040';
        context.strokeRect(x, y, w, h);
        context.textAlign = 'left';
        context.fillStyle = '#e8c060';
        context.font = '13px "Command and Conquer"';
        var name = (u.label || u.name || '').toUpperCase();
        if (n > 1) name += '  x' + n;
        context.fillText(name, x+8, y+16);
        var hp = 0, maxhp = 0;
        for (var i=0; i<n; i++){ hp += Math.max(0, this.selectedUnits[i].health); maxhp += (this.selectedUnits[i].hitPoints||1); }
        var hpr = maxhp ? hp/maxhp : 0;
        context.fillStyle = '#222'; context.fillRect(x+8, y+24, w-66, 7);
        context.fillStyle = hpr>0.5 ? '#6fdc6f' : (hpr>0.25 ? '#e8c060' : '#ff5040');
        context.fillRect(x+8, y+24, (w-66)*hpr, 7);
        context.fillStyle = '#999'; context.font = '10px Arial';
        var cost = (vehicles.types[u.name] && vehicles.types[u.name].cost) || (infantry.types[u.name] && infantry.types[u.name].cost) || 0;
        var line = 'HP ' + Math.round(hp) + ' / ' + Math.round(maxhp);
        if (cost) line += '    COST ' + cost;
        context.fillText(line, x+8, y+46);
        var ot = (u.orders && u.orders.type) || 'idle';
        if (u.orders && u.orders.type=='attack') ot = 'attack: ' + ((u.orders.target && (u.orders.target.label || u.orders.target.name)) || 'target');
        context.fillStyle = '#8fd0ff';
        context.fillText('ORDER: ' + ot.toUpperCase(), x+8, y+60);
        context.textAlign = 'center';
    },
    drawTouchRmb:function(){
        // Engine v3: virtual right-click button (touched devices)
        var r = this.touchRmbRect || {x:396, y:442, w:56, h:56};
        context.fillStyle = 'rgba(20,24,30,0.55)';
        context.beginPath();
        context.arc(r.x+r.w/2, r.y+r.h/2, r.w/2, 0, 2*Math.PI);
        context.fill();
        context.strokeStyle = 'rgba(255,210,74,0.8)';
        context.lineWidth = 2;
        context.stroke();
        context.lineWidth = 1;
        context.fillStyle = 'rgba(255,235,190,0.9)';
        context.font = '10px Arial';
        context.textAlign = 'center';
        context.fillText('RMB', r.x+r.w/2, r.y+r.h/2+3);
        context.textAlign = 'left';
    },
drawScreen:function(){
        var W = LOGIC_W, H = LOGIC_H;
        var camp = game.campaigns[game.faction];
        if (game.step) game.blink++;
    	    context.fillStyle = 'black';
    	    context.fillRect(0,0,W,H);
    	    context.textAlign = 'center';
    	    var footerOn = (game.blink % 40) < 26;
    	    
    	    if (game.state=='menu'){
    	        if (game.titleImage && game.titleImage.width){
    	            context.globalAlpha = 0.5;
    	            context.drawImage(game.titleImage,0,0,W,H);
    	            context.globalAlpha = 1;
    	            context.fillStyle = 'rgba(0,0,0,0.45)';
    	            context.fillRect(0,0,W,H);
    	        }
    	        if (game.logoImage && game.logoImage.width){
    	            context.drawImage(game.logoImage, W/2-28, 6, 56, 56);
    	        }
    	        context.fillStyle = '#e8c060';
    	        context.font = '38px "Command and Conquer"';
    	        context.fillText('COMMAND & CONQUER', W/2, 92);
    	        context.fillStyle = '#9db387';
    	        context.font = '19px "Command and Conquer"';
    	        context.fillText('OPERATION  SILENT  DAWN', W/2, 126);
    	        context.fillStyle = '#999';
    	        context.font = '12px Arial';
    	        context.fillText('Two campaigns  -  forty missions  -  skirmish  -  Sarpedon Peninsula', W/2, 148);
    	        
    	        game.menuRects = [];
    	        var factions = ['gdi','nod'];
    	        for (var i=0;i<2;i++){
    	            var f = game.campaigns[factions[i]];
    	            var bx = 60 + i*272, by = 210, bw = 248, bh = 110;
    	            game.menuRects.push({x:bx,y:by,w:bw,h:bh,kind:'faction',team:factions[i]});
    	            context.fillStyle = 'rgba(0,0,0,0.55)';
    	            context.fillRect(bx,by,bw,bh);
    	            context.strokeStyle = f.color;
    	            context.strokeRect(bx,by,bw,bh);
    	            context.fillStyle = f.color;
    	            context.font = '22px "Command and Conquer"';
    	            context.fillText(f.label, bx+bw/2, by+42);
    	            context.fillStyle = '#aaa';
    	            context.font = '11px Arial';
    	            context.fillText(f.sub, bx+bw/2, by+64);
    	            context.fillText('Progress: mission '+(game.progress[factions[i]]+1)+' of 20', bx+bw/2, by+88);
    	        }
    	        // skirmish
    	        game.menuRects.push({x:W/2-140,y:330,w:280,h:32,kind:'skirmish'});
    	        context.strokeStyle = '#4a6a8a';
    	        context.strokeRect(W/2-140,330,280,32);
    	        context.fillStyle = '#8fd0ff';
    	        context.font = '16px "Command and Conquer"';
    	        context.fillText('SKIRMISH', W/2, 352);
    	        // difficulty toggle
    	        var dy = 374;
    	        game.menuRects.push({x:W/2-140,y:dy,w:280,h:36,kind:'diff'});
    	        context.strokeStyle = '#556';
    	        context.strokeRect(W/2-140,dy,280,36);
    	        context.fillStyle = {easy:'#7fdc7f',normal:'#e8c060',hard:'#ff5040'}[game.difficulty];
    	        context.font = '16px "Command and Conquer"';
    	        context.fillText('DIFFICULTY :  '+game.difficulty.toUpperCase(), W/2, dy+24);
    	        
        // Engine v3: utility screens
        var utilBtns = [
            {kind:'settings', label:'SETTINGS', x:20},
            {kind:'editor', label:'MISSION EDITOR', x:225},
            {kind:'replay', label:'REPLAYS', x:430}
        ];
        for (var ubi=0; ubi<3; ubi++){
            var ub = utilBtns[ubi];
            game.menuRects.push({x:ub.x, y:398, w:190, h:26, kind:ub.kind});
            context.strokeStyle = '#445';
            context.strokeRect(ub.x, 398, 190, 26);
            context.fillStyle = '#9ab';
            context.font = '12px "Command and Conquer"';
            context.fillText(ub.label, ub.x+95, 416);
        }
        context.fillStyle = '#888';
        context.font = '11px Arial';
        context.fillText('Select a campaign  -  progress and difficulty are saved in this browser', W/2, 436);
    	        context.fillText('In battle:  P pauses  -  Options tab quits to menu  -  Ctrl+0-9 control groups', W/2, 456);
    	        context.fillStyle = '#555';
    	        context.fillText('2026 - DRVsoft   |   fan project on A. R. Shankar\'s open-source HTML5 engine   |   no commercial use', W/2, H-14);
    	    }
    	    else if (game.state=='select'){
    	        context.fillStyle = camp.color;
    	        context.font = '26px "Command and Conquer"';
    	        context.fillText(camp.label, W/2, 66);
    	        context.fillStyle = '#888';
    	        context.font = '12px Arial';
    	        context.fillText(camp.sub+'  -  select your mission', W/2, 92);
    	        game.menuRects = [];
    	        var ids = camp.ids;
    	        for (var i=0;i<ids.length;i++){
    	            var d = levels.levelDetails[ids[i]];
    	            var col = i < 10 ? 0 : 1;
    	            var cx = col==0 ? 168 : 472;
    	            var y = 130 + (i%10)*34;
    	            var locked = i > game.progress[game.faction];
    	            game.menuRects.push({x:cx-140,y:y-20,w:280,h:28,kind:'mission',index:i});
    	            context.strokeStyle = locked ? '#332' : camp.color;
    	            context.strokeRect(cx-140,y-20,280,28);
    	            context.font = '11px "Command and Conquer"';
    	            context.fillStyle = locked ? '#443' : camp.color;
    	            context.fillText((i+1)+'.  '+d.title+(locked?'  [X]':''), cx, y);
    	        }
    	        game.menuRects.push({x:W/2-70,y:474,w:140,h:32,kind:'back'});
    	        context.strokeStyle = '#556';
    	        context.strokeRect(W/2-70,474,140,32);
    	        context.fillStyle = '#aaa';
    	        context.font = '14px "Command and Conquer"';
    	        context.fillText('BACK', W/2, 495);
    	    }
    	    else if (game.state=='skirmish'){
    	        var m = SKIRMISH_MAPS[game.skirmishMap];
    	        context.fillStyle = '#8fd0ff';
    	        context.font = '26px "Command and Conquer"';
    	        context.fillText('SKIRMISH', W/2, 70);
    	        context.fillStyle = '#888';
    	        context.font = '12px Arial';
    	        context.fillText('one enemy commander - it deploys, builds and rebuilds its own base', W/2, 96);
    	        game.menuRects = [];
    	        // map selector
    	        context.strokeStyle = '#556'; context.strokeRect(W/2-170,140,340,40);
    	        game.menuRects.push({x:W/2-220,y:140,w:44,h:40,kind:'map',dir:-1});
    	        game.menuRects.push({x:W/2+176,y:140,w:44,h:40,kind:'map',dir:1});
    	        context.font = '18px "Command and Conquer"';
    	        context.fillStyle = '#e8c060';
    	        context.fillText('<', W/2-198, 167); context.fillText('>', W/2+198, 167);
    	        context.fillText('MAP '+(game.skirmishMap+1)+' :  '+m.label, W/2, 167);
    	        // faction
    	        game.menuRects.push({x:W/2-170,y:206,w:340,h:40,kind:'fact'});
    	        var fc = game.campaigns[game.skirmishFaction];
    	        context.strokeStyle = fc.color; context.strokeRect(W/2-170,206,340,40);
    	        context.fillStyle = fc.color;
    	        context.fillText('PLAY AS :  '+game.skirmishFaction.toUpperCase(), W/2, 233);
    	        // difficulty
    	        game.menuRects.push({x:W/2-170,y:272,w:340,h:40,kind:'diff'});
    	        context.strokeStyle = '#556'; context.strokeRect(W/2-170,272,340,40);
    	        context.fillStyle = {easy:'#7fdc7f',normal:'#e8c060',hard:'#ff5040'}[game.difficulty];
    	        context.fillText('DIFFICULTY :  '+game.difficulty.toUpperCase(), W/2, 299);
    	        // launch
    	        game.menuRects.push({x:W/2-170,y:352,w:340,h:48,kind:'launch'});
    	        var lon = footerOn;
    	        context.strokeStyle = lon ? '#7fdc7f' : '#3a6a3a';
    	        context.strokeRect(W/2-170,352,340,48);
    	        context.fillStyle = '#7fdc7f';
    	        context.font = '20px "Command and Conquer"';
    	        context.fillText('COMMENCE BATTLE', W/2, 383);
    	        game.menuRects.push({x:W/2-70,y:440,w:140,h:32,kind:'back'});
    	        context.strokeStyle = '#556'; context.strokeRect(W/2-70,440,140,32);
    	        context.fillStyle = '#aaa';
    	        context.font = '14px "Command and Conquer"';
    	        context.fillText('BACK', W/2, 462);
        // Engine v3: enemy doctrine row (SCUD = mixed GDI/Nod force)
        game.menuRects.push({x:W/2-170,y:318,w:340,h:26,kind:'scud'});
        context.strokeStyle = game.scudMode ? '#c090ff' : '#556';
        context.strokeRect(W/2-170,318,340,26);
        context.fillStyle = game.scudMode ? '#c090ff' : '#888';
        context.font = '14px "Command and Conquer"';
        context.fillText('ENEMY DOCTRINE :  ' + (game.scudMode ? 'SCUD (MIXED FORCE)' : 'STANDARD'), W/2, 336);
        context.fillStyle = '#666'; context.font='11px Arial';
        context.fillText('Superweapons, air support and naval patrols enabled - random side placement', W/2, H-20);
    }
    else if (game.state=='settings'){
        game.drawSettingsScreen();
    }
    else if (game.state=='editor'){
        game.drawEditorScreen();
    }
    else if (game.state=='replay'){
        game.drawReplayScreen();
    }
    else if (game.state=='cutscene'){
        game.drawCutscene();
    }
    	    else if (game.state=='briefmap'){
    	        var d = game.currentDetails();
    	        if (game.theaterMap && game.theaterMap.width){
    	            context.drawImage(game.theaterMap,0,55,W,H-55);
    	        }
    	        context.fillStyle = 'rgba(0,0,0,0.85)';
    	        context.fillRect(0,0,W,55);
    	        context.fillStyle = camp.color;
    	        context.font = '18px "Command and Conquer"';
    	        context.fillText('SARPEDON PENINSULA  -  THEATER MAP', W/2, 24);
    	        context.fillStyle = '#aaa';
    	        context.font = '12px Arial';
    	        context.fillText('MISSION '+(game.levelIndex+1)+' :  '+d.title, W/2, 44);
    	        
    	        // operation path
    	        var pts = camp.mapPts;
    	        var sy = function(p){ return [p[0], 55 + p[1]*(H-55)/480]; };
    	        context.strokeStyle = 'rgba(255,255,255,0.35)';
    	        context.setLineDash && context.setLineDash([4,4]);
    	        context.beginPath();
    	        for (var i=0;i<=game.levelIndex && i<pts.length;i++){
    	            var p = sy(pts[i]);
    	            if (i==0) context.moveTo(p[0],p[1]); else context.lineTo(p[0],p[1]);
    	        }
    	        context.stroke();
    	        context.setLineDash && context.setLineDash([]);
    	        for (var i=0;i<pts.length;i++){
    	            var p = sy(pts[i]);
    	            if (i < game.levelIndex){
    	                context.fillStyle = '#7fdc7f';
    	                context.beginPath(); context.arc(p[0],p[1],5,0,2*Math.PI); context.fill();
    	            } else if (i == game.levelIndex){
    	                // blinking target reticle
    	                var t = (game.blink % 30)/30;
    	                context.strokeStyle = camp.color;
    	                context.lineWidth = 2;
    	                context.beginPath(); context.arc(p[0],p[1],7,0,2*Math.PI); context.stroke();
    	                context.beginPath(); context.arc(p[0],p[1],10+t*14,0,2*Math.PI);
    	                context.strokeStyle = 'rgba(255,'+(game.faction=='gdi'?'200,80':'70,50')+','+(1-t)+')';
    	                context.stroke();
    	                context.lineWidth = 1;
    	                context.strokeStyle = camp.color;
    	                context.beginPath();
    	                context.moveTo(p[0]-16,p[1]); context.lineTo(p[0]-5,p[1]);
    	                context.moveTo(p[0]+5,p[1]); context.lineTo(p[0]+16,p[1]);
    	                context.moveTo(p[0],p[1]-16); context.lineTo(p[0],p[1]-5);
    	                context.moveTo(p[0],p[1]+5); context.lineTo(p[0],p[1]+16);
    	                context.stroke();
    	                context.fillStyle = camp.color;
    	                context.font = '13px "Command and Conquer"';
    	                var lx = Math.min(Math.max(p[0],70),W-70);
    	                context.fillText(d.title, lx, p[1]-24);
    	            } else if (i <= game.progress[game.faction]){
    	                context.fillStyle = 'rgba(200,200,200,0.5)';
    	                context.beginPath(); context.arc(p[0],p[1],4,0,2*Math.PI); context.fill();
    	            }
    	        }
    	        if (footerOn){
    	            context.fillStyle = camp.color;
    	            context.font = '15px "Command and Conquer"';
    	            context.fillText('CLICK FOR MISSION BRIEFING', W/2, H-20);
    	        }
    	    }
    	    else if (game.state=='briefing'){
    	        var d = game.currentDetails();
    	        context.fillStyle = camp.color;
    	        context.font = '24px "Command and Conquer"';
    	        context.fillText('MISSION '+(game.levelIndex+1)+' :  '+d.title, W/2, 60);
    	        context.fillStyle = game.faction=='gdi' ? '#4a4' : '#a44';
    	        context.font = '13px "Command and Conquer"';
    	        context.fillText(game.faction=='gdi' ?
    	            '- INCOMING TRANSMISSION - EVA -' :
    	            '- THE VOICE OF KANE SPEAKS THROUGH SETH -', W/2, 92);
	        if (game.step) game.briefChars += 2;
	        var remaining = game.briefChars;
    	        context.textAlign = 'left';
    	        context.font = '14px "Courier New", monospace';
    	        context.fillStyle = game.faction=='gdi' ? '#7fdc7f' : '#e8a080';
    	        var y = 128;
    	        for (var i=0;i<d.briefing.length;i++){
    	            var line = d.briefing[i];
    	            if (remaining <= 0) break;
    	            var shown = line.substring(0, Math.max(0,Math.min(line.length, remaining)));
    	            context.fillText(shown, 70, y);
    	            remaining -= line.length;
    	            y += 22;
    	        }
    	        context.textAlign = 'center';
    	        // transmission interference: scanlines + roaming static bar
    	        context.fillStyle = 'rgba(0,0,0,0.16)';
    	        for (var sl = 104; sl < H-50; sl += 4){ context.fillRect(56, sl, W-112, 1); }
    	        if ((game.blink % 47) < 3){
    	            var band = 110 + (game.blink*13) % (H-180);
    	            context.fillStyle = 'rgba(160,220,180,0.10)';
    	            context.fillRect(56, band, W-112, 9);
    	        }
    	        if (footerOn){
    	            context.fillStyle = camp.color;
    	            context.font = '15px "Command and Conquer"';
    	            var total = 0;
    	            for (var i=0;i<d.briefing.length;i++){ total += d.briefing[i].length; }
    	            context.fillText(game.briefChars>=total ? 'CLICK TO COMMENCE OPERATION' : 'CLICK TO SKIP', W/2, H-30);
    	        }
    	    }
    	    else if (game.state=='won'){
    	        var d = game.currentDetails();
    	        context.fillStyle = '#7fdc7f';
    	        context.font = '30px "Command and Conquer"';
    	        context.fillText('MISSION ACCOMPLISHED', W/2, 92);
    	        // battle statistics
    	        var secs = Math.max(1,Math.round(((new Date().getTime())-(game.stats.t0||new Date().getTime()))/1000));
    	        var mm = Math.floor(secs/60), ss = secs%60;
    	        context.fillStyle = '#b8b890';
    	        context.font = '13px "Courier New", monospace';
    	        context.fillText('TIME '+mm+':'+(ss<10?'0':'')+ss
    	            +'    BUILT '+game.stats.built
    	            +'    LOST '+game.stats.lost
    	            +'    DESTROYED '+game.stats.destroyed, W/2, 130);
    	        context.font = '14px "Courier New", monospace';
    	        context.fillStyle = '#b8b890';
    	        var y = 180;
    	        for (var i=0;i<d.debrief.length;i++){
    	            context.fillText(d.debrief[i], W/2, y); y += 24;
    	        }
    	        if (footerOn){
    	            context.fillStyle = camp.color;
    	            context.font = '15px "Command and Conquer"';
    	            context.fillText(game.levelIndex+1 < game.currentIds().length ?
    	                'CLICK FOR NEXT MISSION' : 'CLICK TO CONTINUE', W/2, H-40);
    	        }
    	    }
    	    else if (game.state=='lost'){
    	        context.fillStyle = '#d04030';
    	        context.font = '30px "Command and Conquer"';
    	        context.fillText('MISSION FAILED', W/2, 110);
    	        context.font = '14px "Courier New", monospace';
    	        context.fillStyle = '#b09080';
    	        if (game.faction=='gdi'){
    	            context.fillText('Our forces in the sector have been lost, Commander.', W/2, 180);
    	            context.fillText('The Brotherhood is broadcasting the wreckage on every channel.', W/2, 206);
    	        } else {
    	            context.fillText('Your brothers are dead and the operation is blown.', W/2, 180);
    	            context.fillText('Kane does not accept failure twice, Commander.', W/2, 206);
    	        }
    	        if (footerOn){
    	            context.fillStyle = camp.color;
    	            context.font = '15px "Command and Conquer"';
    	            context.fillText('CLICK TO RETRY THE MISSION', W/2, H-40);
    	        }
    	    }
    	    else if (game.state=='complete'){
    	        context.fillStyle = camp.color;
    	        context.font = '28px "Command and Conquer"';
    	        context.fillText('CAMPAIGN COMPLETE', W/2, 74);
    	        context.font = '14px "Courier New", monospace';
    	        context.fillStyle = '#b8b890';
    	        var lines = camp.epilogue;
    	        var y = 126;
    	        for (var i=0;i<lines.length;i++){ context.fillText(lines[i], W/2, y); y += 23; }
    	        context.fillStyle = '#d04030';
    	        context.font = '22px "Command and Conquer"';
    	        context.fillText(camp.epiTag, W/2, y+16);
    	        if (footerOn){
    	            context.fillStyle = '#e8c060';
    	            context.font = '15px "Command and Conquer"';
    	            context.fillText('CLICK FOR MAIN MENU', W/2, H-24);
    	        }
    	    }
    	    context.textAlign = 'left';
    	    
    	    if (mouse.insideCanvas && mouse.cursors){
    	        mouse.cursor = mouse.cursors['default'];
    	        mouse.drawCursor();
    	    }
    	    game.drawWipe();
    	},
    	cutscene:null,
    drawCutscene:function(){
        var W = LOGIC_W, H = LOGIC_H;
        var cs = game.cutscene; if (game.step) cs.t++;
    	    var t = cs.t;
    	    context.textAlign = 'center';
    	    if (cs.key=='gdi-intro'){
    	        // night sea landing
    	        var g = context.createLinearGradient(0,0,0,H);
    	        g.addColorStop(0,'#04060e'); g.addColorStop(0.55,'#0a1428'); g.addColorStop(1,'#12305a');
    	        context.fillStyle = g; context.fillRect(0,0,W,H);
    	        for (var i=0;i<40;i++){
    	            context.fillStyle = 'rgba(255,255,255,'+(0.25+0.5*((i*37+t)%20)/20)+')';
    	            context.fillRect((i*167)%W, (i*89)%Math.floor(H*0.4), 1, 1);
    	        }
    	        // shore silhouette
    	        context.fillStyle = '#060a08';
    	        context.beginPath();
    	        context.moveTo(0,H*0.52);
    	        for (var x=0;x<=W;x+=40){ context.lineTo(x, H*0.52 - 14*Math.sin(x*0.013+2)); }
    	        context.lineTo(W,H*0.62); context.lineTo(0,H*0.62); context.fill();
    	        // sea
    	        context.fillStyle = '#0d2038'; context.fillRect(0,H*0.60,W,H*0.4);
    	        for (var i=0;i<14;i++){
    	            var wy = H*0.62 + i*14;
    	            context.strokeStyle = 'rgba(140,180,210,'+(0.06+0.05*Math.sin(t*0.1+i))+')';
    	            context.beginPath(); context.moveTo(0,wy); context.lineTo(W,wy+3*Math.sin(t*0.05+i)); context.stroke();
    	        }
    	        // landing craft advancing up-screen
    	        for (var i=0;i<3;i++){
    	            var cy = H*0.95 - Math.min(t*0.8, H*0.30) + i*26;
    	            var cx = W*0.30 + i*120 + 6*Math.sin(t*0.04+i*2);
    	            context.fillStyle = '#2c3138';
    	            context.fillRect(cx-16, cy-7, 32, 14);
    	            context.fillStyle = '#3d444d';
    	            context.fillRect(cx-10, cy-11, 20, 6);
    	            context.fillStyle = 'rgba(220,235,245,0.25)';
    	            context.fillRect(cx-14, cy+8, 28, 3);
    	        }
    	        // searchlight sweep
    	        var sw = Math.sin(t*0.02)*0.9;
    	        context.fillStyle = 'rgba(255,250,200,0.06)';
    	        context.beginPath();
    	        context.moveTo(W*0.86, H*0.5);
    	        context.lineTo(W*0.86 + 500*Math.sin(sw)-120, H);
    	        context.lineTo(W*0.86 + 500*Math.sin(sw)+120, H);
    	        context.fill();
    	        if (t>40){
    	            context.fillStyle = '#9db387'; context.font = '14px "Courier New", monospace';
    	            context.fillText('SARPEDON PENINSULA - 04:00 LOCAL', W/2, 70);
    	        }
    	        if (t>90){
    	            context.fillStyle = '#e8c060'; context.font = '30px "Command and Conquer"';
    	            context.fillText('OPERATION  SILENT  DAWN', W/2, 120);
    	        }
    	    }
    	    else if (cs.key=='nod-intro'){
    	        var g = context.createLinearGradient(0,0,0,H);
    	        g.addColorStop(0,'#160404'); g.addColorStop(1,'#3a0a06');
    	        context.fillStyle = g; context.fillRect(0,0,W,H);
    	        // emblem: triangle sigil fading in
    	        var a = Math.min(1, t/70);
    	        context.strokeStyle = 'rgba(255,70,50,'+a+')';
    	        context.lineWidth = 3;
    	        context.beginPath();
    	        context.moveTo(W/2, 90); context.lineTo(W/2-84, 232); context.lineTo(W/2+84, 232); context.closePath();
    	        context.stroke();
    	        context.beginPath();
    	        context.moveTo(W/2, 130); context.lineTo(W/2-52, 218); context.lineTo(W/2+52, 218); context.closePath();
    	        context.stroke();
    	        context.lineWidth = 1;
    	        context.fillStyle = 'rgba(255,70,50,'+(a*0.7*(0.7+0.3*Math.sin(t*0.15)))+')';
    	        context.beginPath(); context.arc(W/2, 190, 12, 0, 2*Math.PI); context.fill();
    	        // marching column silhouettes
    	        for (var i=0;i<24;i++){
    	            var mx = ((i*54 + t*1.6) % (W+60)) - 30;
    	            var my = H*0.72 + (i%3)*16;
    	            context.fillStyle = 'rgba(0,0,0,0.85)';
    	            context.fillRect(mx, my - 14 + 2*Math.sin(t*0.3+i), 6, 14);
    	            context.fillRect(mx+1, my-19+2*Math.sin(t*0.3+i), 4, 4);
    	        }
    	        context.fillStyle = 'rgba(60,8,4,0.9)'; context.fillRect(0,H*0.78,W,H*0.22);
    	        if (t>50){
    	            context.fillStyle = '#e8a080'; context.font = '14px "Courier New", monospace';
    	            context.fillText('THE BROTHERHOOD REMEMBERS SARPEDON', W/2, 300);
    	        }
    	        if (t>100){
    	            context.fillStyle = '#ff5040'; context.font = '30px "Command and Conquer"';
    	            context.fillText('THE  SERPENT  WAKES', W/2, 345);
    	        }
    	    }
    	    else if (cs.key=='gdi-finale'){
    	        var g = context.createLinearGradient(0,0,0,H);
    	        g.addColorStop(0,'#0a0d18'); g.addColorStop(1,'#232a20');
    	        context.fillStyle = g; context.fillRect(0,0,W,H);
    	        // fortress skyline that collapses after the beam
    	        var heights = [40,70,55,95,62,110,50,78,44];
    	        var beamT = 90;
    	        for (var i=0;i<heights.length;i++){
    	            var bh = heights[i];
    	            if (t > beamT+12){ bh = Math.max(14, bh - (t-beamT-12)*1.6); }
    	            context.fillStyle = '#10150f';
    	            context.fillRect(60+i*58, H*0.72-bh, 44, bh);
    	        }
    	        context.fillStyle = '#151a12'; context.fillRect(0,H*0.72,W,H*0.28);
    	        if (t > beamT && t < beamT+26){
    	            var bt = (t-beamT)/26;
    	            var bw = 26*(1-bt)+4;
    	            context.fillStyle = 'rgba(160,205,255,'+(0.8*(1-bt))+')';
    	            context.fillRect(W/2-bw/2, 0, bw, H*0.72);
    	            context.fillStyle = 'rgba(255,255,255,'+(0.6*(1-bt))+')';
    	            context.fillRect(W/2-bw/6, 0, bw/3, H*0.72);
    	        }
    	        if (t >= beamT+2 && t < beamT+10){
    	            context.fillStyle = 'rgba(255,255,255,'+(0.7*(1-(t-beamT-2)/8))+')';
    	            context.fillRect(0,0,W,H);
    	        }
    	        if (t>beamT+30){
    	            context.fillStyle = '#7fdc7f'; context.font = '16px "Courier New", monospace';
    	            context.fillText('THE LAST HARBOR HAS FALLEN', W/2, H*0.84);
    	        }
    	        if (t>beamT+60){
    	            context.fillStyle = '#e8c060'; context.font = '28px "Command and Conquer"';
    	            context.fillText('PENINSULA  SECURED', W/2, H*0.90);
    	        }
    	    }
    	    else if (cs.key=='nod-finale'){
    	        var g = context.createLinearGradient(0,0,0,H);
    	        g.addColorStop(0,'#1a0604'); g.addColorStop(1,'#050300');
    	        context.fillStyle = g; context.fillRect(0,0,W,H);
    	        context.fillStyle = '#0c0805'; context.fillRect(0,H*0.7,W,H*0.3);
    	        // ballistic arc
    	        var mt = Math.min(1, t/110);
    	        var mx = 60 + mt*(W-160);
    	        var my = H*0.66 - Math.sin(mt*Math.PI)*H*0.5;
    	        context.strokeStyle = 'rgba(255,160,80,0.5)';
    	        context.beginPath();
    	        for (var k=0;k<=40;k++){
    	            var kt = mt*k/40;
    	            var kx = 60 + kt*(W-160);
    	            var ky = H*0.66 - Math.sin(kt*Math.PI)*H*0.5;
    	            if (k==0) context.moveTo(kx,ky); else context.lineTo(kx,ky);
    	        }
    	        context.stroke();
    	        if (mt < 1){
    	            context.fillStyle = '#ddd';
    	            context.fillRect(mx-2,my-6,4,12);
    	            context.fillStyle = 'rgba(255,140,50,0.9)';
    	            context.fillRect(mx-1,my+6,2,5);
    	        } else {
    	            var et = Math.min(1,(t-110)/50);
    	            if (t < 118){
    	                context.fillStyle = 'rgba(255,255,255,'+(0.8*(1-(t-110)/8))+')';
    	                context.fillRect(0,0,W,H);
    	            }
    	            var ex = 60 + (W-160), ey = H*0.66;
    	            context.fillStyle = 'rgba(255,'+Math.floor(160-120*et)+',40,'+(0.7*(1-et))+')';
    	            context.beginPath(); context.arc(ex,ey-30-et*70, 24+et*55, 0, 2*Math.PI); context.fill();
    	            context.fillStyle = 'rgba(120,80,60,'+(0.6*(1-et))+')';
    	            context.fillRect(ex-8, ey-40-et*70, 16, 40+et*70);
    	        }
    	        if (t>140){
    	            context.fillStyle = '#e8a080'; context.font = '16px "Courier New", monospace';
    	            context.fillText('THE DAWN IS OURS', W/2, H*0.84);
    	        }
    	        if (t>170){
    	            context.fillStyle = '#ff5040'; context.font = '28px "Command and Conquer"';
    	            context.fillText('PEACE  THROUGH  POWER', W/2, H*0.90);
    	        }
    	    }
    	    if ((game.blink % 40) < 26){
    	        context.fillStyle = '#777';
    	        context.font = '12px Arial';
    	        context.fillText('click to continue', W/2, H-14);
    	    }
    	    context.textAlign = 'left';
    	},
    	// ================= AI FIELD COMMANDER =================
    	aiTick:function(){
    	    if (game.state != 'play' || game.paused || !game.ai || !game.currentLevel) return;
    	    var ai = game.ai;
    	    var team = game.currentLevel.team;
    	    var eTeam = (team=='gdi') ? 'nod' : 'gdi';
    	    var infAt = (eTeam=='nod') ? 'hand-of-nod' : 'barracks';
    	    
    	    var hasRef=false, infBldg=null, factory=null, yard=null;
    	    for (var i=0;i<game.buildings.length;i++){
    	        var b = game.buildings[i];
    	        if (b.team == team) continue;
    	        if (b.name=='refinery') hasRef = true;
    	        if (b.name==infAt && !infBldg) infBldg = b;
    	        if (b.name=='weapons-factory' && !factory) factory = b;
    	        if (b.name=='construction-yard' && !yard) yard = b;
    	    }
    	    // war economy: double income while their refinery stands
    	    ai.credits += hasRef ? ai.income*2 : ai.income;
    	    
    	    var force = [];
    	    for (var i=0;i<game.units.length;i++){
    	        var u = game.units[i];
    	        if (u.team != team && u.name != 'harvester' && u.name != 'mcv' && !u.isShip){ force.push(u); }
    	    }
    	    
    	    // skirmish: the AI expands its own base from the construction yard
    	    if (ai.builder && yard){
    	        game.aiBuild(yard, eTeam, ai);
    	    }
    	    // production: infantry from the hand/barracks, vehicles from factory or yard
    	    // (when the builder is saving for a structure, production stands down)
    	    var saving = ai.builder && ai.saving && ai.credits < ai.saving + 300;
    	    if (force.length < ai.maxForce && !saving){
    	        var pools = [];
    	        if (infBldg && ai.infantry && ai.infantry.length) pools.push('i');
    	        var vSpawn = factory || yard;
    	        if (vSpawn && ai.vehicles && ai.vehicles.length) pools.push('v');
    	        if (pools.length){
    	            var kind = pools.length==2 ? (Math.random()<0.45?'i':'v') : pools[0];
    	            if (kind=='i'){
    	                var pick = ai.infantry[Math.floor(Math.random()*ai.infantry.length)];
                 var name = pick && pick.name ? pick.name : pick;
                 var prow = pick && pick.row;
    	                var cost = infantry.types[name] ? infantry.types[name].cost : 100000;
    	                if (ai.credits >= cost){
    	                    ai.credits -= cost;
    	                    game.units.push(infantry.add({name:name,team:eTeam,factionRow:prow,
    	                        x:infBldg.x + infBldg.gridWidth/2 + (Math.random()*2-1),
    	                        y:infBldg.y + infBldg.gridHeight + 0.5,
    	                        orders:{type:'guard'}}));
    	                }
    	            } else {
    	                var pick = ai.vehicles[Math.floor(Math.random()*ai.vehicles.length)];
                 var name = pick && pick.name ? pick.name : pick;
                 var prow = pick && pick.row;
    	                var cost = vehicles.types[name] ? vehicles.types[name].cost : 100000;
    	                if (ai.credits >= cost){
    	                    ai.credits -= cost;
    	                    game.units.push(vehicles.add({name:name,team:eTeam,factionRow:prow,
    	                        x:vSpawn.x + vSpawn.gridWidth/2,
    	                        y:vSpawn.y + vSpawn.gridHeight + 1,
    	                        moveDirection:16,turretDirection:16,
    	                        orders:{type:'guard'}}));
    	                }
    	            }
    	        }
    	    }
    	    
    	    // assault waves
    	    ai.waveTimer++;
    	    var due = ai.started ? ai.waveInterval : ai.waveDelay;
    	    if (ai.waveTimer >= due){
    	        ai.waveTimer = 0;
    	        ai.started = true;
    	        var target = game.pickPlayerTarget();
    	        if (target){
    	            for (var i=0;i<force.length;i++){
    	                if (force[i].orders && force[i].orders.type=='guard'){
    	                    force[i].orders = {type:'attack',target:target};
    	                }
    	            }
    	        }
    	    }
    	},
    	aiBuild:function(yard, eTeam, ai){
    	    var counts = {}, total = 0;
    	    for (var i=0;i<game.buildings.length;i++){
    	        var b = game.buildings[i];
    	        if (b.team != eTeam) continue;
    	        counts[b.name] = (counts[b.name]||0)+1; total++;
    	    }
    	    var towers = 0;
    	    for (var i=0;i<game.turrets.length;i++){
    	        if (game.turrets[i].team == eTeam){ towers++; total++; }
    	    }
    	    if (total >= 16) return;
    	    var infB = eTeam=='nod' ? 'hand-of-nod' : 'barracks';
    	    var defT = eTeam=='nod' ? 'gun-turret' : 'guard-tower';
    // Engine v3: SCUD doctrine - alternate between GDI and Nod support structures
    if (ai.scud){
        var altInf = eTeam=='nod' ? 'barracks' : 'hand-of-nod';
        var altDef = eTeam=='nod' ? 'guard-tower' : 'gun-turret';
        if ((counts[infB]||0) > (counts[altInf]||0)){ infB = altInf; }
        if ((counts[defT]||0) > (counts[altDef]||0)){ defT = altDef; }
    }

    	    // priority order for the expansion
    	    var want = null;
    	    if (!counts['power-plant'] || counts['power-plant']*1 + (counts['advanced-power-plant']||0)*2 < Math.ceil(total/4)){ want='power-plant'; }
    	    else if (!counts['refinery']){ want='refinery'; }
    	    else if (!counts[infB]){ want=infB; }
    	    else if (!counts['weapons-factory']){ want='weapons-factory'; }
    	    else if (towers < 3 + (game.difficulty=='hard'?2:0)){ want=defT; }
    	    else if (!counts['advanced-power-plant']){ want='advanced-power-plant'; }
    	    else if ((counts['tiberium-silo']||0) < 1){ want='tiberium-silo'; }
    	    else if (towers < 6 && eTeam=='nod' && counts['advanced-power-plant']){ want='obelisk'; }
    	    else if (towers < 6){ want=defT; }
    	    if (!want){ ai.saving = 0; return; }
    	    var isTurret = !!turrets.turretDetails[want];
    	    var det = isTurret ? turrets.turretDetails[want] : buildings.buildingDetails[want];
    	    if (!det){ ai.saving = 0; return; }
    	    var cost = det.cost||500;
    	    if (ai.credits < cost){ ai.saving = cost; return; }   // reserve funds
    	    if (Math.random() > 0.6) return;
    	    var shape = det.gridShape;
    	    var og = game.currentLevel.obstructionGrid;
    	    var occupied = function(x,y){
    	        if (!og[y] || og[y][x] === undefined || og[y][x]==1) return true;
    	        for (var i=0;i<game.buildings.length;i++){
    	            var b = game.buildings[i];
    	            if (x>=b.x-1 && x<=b.x+b.gridWidth && y>=b.y-1 && y<=b.y+b.gridHeight) return true;
    	        }
    	        for (var i=0;i<game.turrets.length;i++){
    	            var t = game.turrets[i];
    	            if (Math.abs(x-t.x)<=1 && Math.abs(y-t.y)<=1) return true;
    	        }
    	        for (var i=0;i<game.overlay.length;i++){
    	            var o = game.overlay[i];
    	            if (o.x==x && o.y==y) return true;
    	        }
    	        return false;
    	    };
    	    for (var attempt=0; attempt<24; attempt++){
    	        var r = 3 + Math.random()* (isTurret ? 8 : 6);
    	        var th = Math.random()*2*Math.PI;
    	        var bx = Math.round(yard.x + 1 + r*Math.cos(th));
    	        var by = Math.round(yard.y + 1 + r*Math.sin(th));
    	        var ok = true;
    	        for (var yy=0; yy<shape.length && ok; yy++){
    	            for (var xx=0; xx<shape[yy].length && ok; xx++){
    	                if (shape[yy][xx]==1 && occupied(bx+xx, by+yy)){ ok=false; }
    	            }
    	        }
    	        if (ok){
    	            ai.credits -= cost;
    	            ai.saving = 0;
    	            if (isTurret){
    	                game.turrets.push(turrets.add({name:want, x:bx, y:by, team:eTeam, status:'build'}));
    	            } else {
    	                game.buildings.push(buildings.add({name:want, x:bx, y:by, team:eTeam, status:'build'}));
    	            }
    	            return;
    	        }
    	    }
    	},
    	pickPlayerTarget:function(){
    	    var team = game.currentLevel.team, cands = [];
    	    for (var i=0;i<game.buildings.length;i++){ if (game.buildings[i].team==team) cands.push(game.buildings[i]); }
    	    if (!cands.length){ for (var i=0;i<game.turrets.length;i++){ if (game.turrets[i].team==team) cands.push(game.turrets[i]); } }
    	    if (!cands.length){ for (var i=0;i<game.units.length;i++){ if (game.units[i].team==team) cands.push(game.units[i]); } }
    	    if (!cands.length) return null;
    	    return cands[Math.floor(Math.random()*cands.length)];
    	},
    drawGroundFx:function(){
        var gs = game.gridSize;
        if (game.step) game.gfxT = (game.gfxT||0) + 1;
        // shoreline shimmer
        if (game.shoreCells){
            for (var i=0;i<game.shoreCells.length;i++){
                var sc = game.shoreCells[i];
                var px = sc.x*gs + game.viewportAdjustX;
                var py = sc.y*gs + game.viewportAdjustY;
                if (px < -24 || py < 0 || px > LOGIC_W || py > game.viewportTop+(game.viewportHeight||480)) continue;
                var a = 0.10 + 0.12*Math.sin(game.gfxT*0.07 + sc.h);
                if (a <= 0.02) continue;
                context.fillStyle = 'rgba(210,235,250,'+a+')';
                context.fillRect(px + 3 + 3*Math.sin(game.gfxT*0.05 + sc.h*2), py + 8 + sc.h, 7, 1.5);
            }
        }
        // decals: tank tracks, scorch marks, ship wakes and rain splashes
        for (var i=game.decals.length-1;i>=0;i--){
            var d = game.decals[i];
            if (game.step){
                d.age++;
                var life = d.t=='track' ? 480 : d.t=='scorch' ? 900 : d.t=='wake' ? 55 : d.t=='splash' ? 16 : 900;
                if (d.age > life){ game.decals.splice(i,1); continue; }
            }
            var life = d.t=='track' ? 480 : d.t=='scorch' ? 900 : d.t=='wake' ? 55 : d.t=='splash' ? 16 : 900;
            var fade = 1 - d.age/life;
            var px = d.x*gs + game.viewportAdjustX;
            var py = d.y*gs + game.viewportAdjustY;
            if (px < -40 || px > LOGIC_W+40 || py < -40 || py > LOGIC_H+40) continue;
            if (d.t=='track'){
                context.save();
                context.translate(px, py);
                context.rotate(d.a);
                context.fillStyle = 'rgba(28,24,18,'+(0.30*fade)+')';
                context.fillRect(-4, -2, 2, 4);
                context.fillRect(2, -2, 2, 4);
                context.restore();
            } else if (d.t=='wake'){
                var wr = 3 + d.age*0.30;
                context.strokeStyle = 'rgba(220,235,245,'+(0.26*fade)+')';
                context.lineWidth = 1.5;
                context.beginPath();
                if (context.ellipse){ context.ellipse(px, py, wr, wr*0.55, 0, 0, 2*Math.PI); }
                else { context.arc(px, py, wr, 0, 2*Math.PI); }
                context.stroke();
                context.lineWidth = 1;
            } else if (d.t=='splash'){
                var sr = 1 + d.age*0.16;
                context.strokeStyle = 'rgba(205,225,245,'+(0.34*fade)+')';
                context.beginPath();
                context.arc(px, py, sr, 0, 2*Math.PI);
                context.stroke();
            } else {
                context.beginPath();
                context.fillStyle = 'rgba(18,15,12,'+(0.38*fade)+')';
                context.arc(px, py, d.r, 0, 2*Math.PI);
                context.fill();
            }
        }
    },
    buildFxSprites:function(){
        // soft radial drop shadow for units (ellipse via scaled circle)
        (function(){
            var s = document.createElement('canvas'); s.width = 64; s.height = 40;
            var c = s.getContext('2d');
            c.save(); c.translate(32,20); c.scale(1, 40/64);
            var g = c.createRadialGradient(0,0,2, 0,0,30);
            g.addColorStop(0,'rgba(0,0,0,0.30)');
            g.addColorStop(0.7,'rgba(0,0,0,0.16)');
            g.addColorStop(1,'rgba(0,0,0,0)');
            c.fillStyle = g;
            c.beginPath(); c.arc(0,0,30,0,2*Math.PI); c.fill();
            c.restore();
            game.shadowSprite = s;
            game.shadowSpriteBase = s;   // Engine v3: settings may hide it (toggle)
        })();
        // warm glow for night light pools
        (function(){
            var s = document.createElement('canvas'); s.width = 96; s.height = 96;
            var c = s.getContext('2d');
            var g = c.createRadialGradient(48,48,2, 48,48,46);
            g.addColorStop(0,'rgba(255,200,120,0.55)');
            g.addColorStop(0.4,'rgba(255,170,80,0.22)');
            g.addColorStop(1,'rgba(255,150,60,0)');
            c.fillStyle = g; c.fillRect(0,0,96,96);
            game.lightSprite = s;
        })();
        // full-screen vignette (drawn over the battlefield each frame)
        (function(){
            var s = document.createElement('canvas'); s.width = LOGIC_W; s.height = LOGIC_H;
            var c = s.getContext('2d');
            var cx = LOGIC_W/2, cy = LOGIC_H/2;
            var g = c.createRadialGradient(cx,cy, Math.min(LOGIC_W,LOGIC_H)*0.42, cx,cy, Math.max(LOGIC_W,LOGIC_H)*0.72);
            g.addColorStop(0,'rgba(0,0,0,0)');
            g.addColorStop(1,'rgba(0,0,0,0.26)');
            c.fillStyle = g; c.fillRect(0,0,LOGIC_W,LOGIC_H);
            game.vignette = s;
        })();
        // two interleaved water tiles (48x24, wave = 3 full cycles per tile so it
        // repeats seamlessly both ways) for a subtle rolling-surface animation
        game.waterTiles = (function(){
            function make(phase){
                var s = document.createElement('canvas'); s.width = 48; s.height = 24;
                var c = s.getContext('2d');
                c.clearRect(0,0,48,24);
                c.strokeStyle = 'rgba(200,230,255,0.10)';
                c.lineWidth = 1;
                var k = 2*Math.PI*3/48;
                for (var r=0;r<2;r++){
                    var yy = r*12 + 6;
                    c.beginPath();
                    for (var x=0;x<=48;x+=2){
                        var yy2 = yy + Math.sin(x*k + phase + r*1.9)*1.5;
                        if (x===0) c.moveTo(x,yy2); else c.lineTo(x,yy2);
                    }
                    c.stroke();
                }
                c.fillStyle = 'rgba(220,240,255,0.08)';
                c.fillRect(7, 4, 3, 1); c.fillRect(29, 16, 3, 1); c.fillRect(41, 8, 2, 1);
                return s;
            }
            return [make(0), make(2.1)];
        })();
    },
    drawWater:function(){
        // Engine v2: animated water surface over map water cells (2-frame scroll,
        // two tile copies per cell so the 24px shift wraps seamlessly)
        var cur = game.currentLevel;
        if (!cur || !game.waterTiles || !cur.waterMask) return;
        var gs = game.gridSize;
        var vx0 = Math.max(0, Math.floor(game.viewportX/gs));
        var vy0 = Math.max(0, Math.floor(game.viewportY/gs));
        var vx1 = Math.min(30, Math.ceil((game.viewportX+(game.viewportWidth||LOGIC_W))/gs));
        var vy1 = Math.min(30, Math.ceil((game.viewportY+(game.viewportHeight||480))/gs));
        var t = Math.floor((game.gfxT||0)/4) % 2;
        var tile = game.waterTiles[t];
        var off = Math.floor((game.gfxT||0)/2) % 24;
        for (var gy=vy0; gy<=vy1; gy++){
            if (!cur.waterMask[gy]) continue;
            for (var gx=vx0; gx<=vx1; gx++){
                if (!cur.waterMask[gy][gx]) continue;
                var px = gx*gs + game.viewportAdjustX;
                var py = gy*gs + game.viewportAdjustY;
                if (px > LOGIC_W || py > LOGIC_H || px+gs < 0 || py+gs < 0) continue;
                context.drawImage(tile, px, py - off, gs, gs);
                context.drawImage(tile, px, py - off + 24, gs, gs);
            }
        }
    },
    drawAmbient:function(){
        // Engine v2: layered atmosphere (gradients instead of flat tints,
        // night light pools, particle rain, drifting cloud shadows, vignette)
        var details = game.currentLevel ? game.currentLevel.details : null;
        var amb = details ? details.ambient : null;
        var x = game.viewportLeft, y = game.viewportTop;
        var vw = game.viewportWidth || LOGIC_W - x, vh = game.viewportHeight || 480;
        if (amb == 'dusk'){
            var gd = context.createLinearGradient(0, y, 0, y+vh);
            gd.addColorStop(0, 'rgba(255,140,60,0.03)');
            gd.addColorStop(0.55, 'rgba(255,120,45,0.10)');
            gd.addColorStop(1, 'rgba(255,100,40,0.17)');
            context.fillStyle = gd;
            context.fillRect(x, y, vw, vh);
        } else if (amb == 'night'){
            var gn = context.createLinearGradient(0, y, 0, y+vh);
            gn.addColorStop(0, 'rgba(8,12,42,0.40)');
            gn.addColorStop(1, 'rgba(14,24,64,0.26)');
            context.fillStyle = gn;
            context.fillRect(x, y, vw, vh);
            // warm light pools around friendly structures and units
            if (game.lightSprite){
                context.save();
                context.globalCompositeOperation = 'lighter';
                var team = game.currentLevel.team, n = 0;
                var i, b, lx, ly, r;
                for (i=0; i<game.buildings.length && n<fxCap(28); i++){
                    b = game.buildings[i];
                    if (b.status == 'build') continue;   // Engine v3 floodlights: enemy structures glow too
                    lx = (b.x + (b.gridWidth||1)/2)*game.gridSize + game.viewportAdjustX;
                    ly = (b.y + (b.gridHeight||1)/2)*game.gridSize + game.viewportAdjustY;
                    if (lx < x-48 || lx > x+vw+48 || ly < y-48 || ly > y+vh+48) continue;
                    r = 46 + (b.gridWidth||2)*11;
                    context.globalAlpha = 0.15;
                    context.drawImage(game.lightSprite, lx-r/2, ly-r/2, r, r);
                    n++;
                }
                for (i=0; i<game.units.length && n<fxCap(36); i++){
                    b = game.units[i];
                    if (b.isShip) continue;   // Engine v3 floodlights: enemy units glow too
                    lx = b.x*game.gridSize + game.viewportAdjustX;
                    ly = b.y*game.gridSize + game.viewportAdjustY;
                    if (lx < x-32 || lx > x+vw+32 || ly < y-32 || ly > y+vh+32) continue;
                    context.globalAlpha = 0.10;
                    context.drawImage(game.lightSprite, lx-15, ly-15, 30, 30);
                    n++;
                }
                // Engine v3: tiberium fields pulse with green light
                var tg = 0;
                for (i=0; i<game.overlay.length && tg<fxCap(20); i++){
                    b = game.overlay[i];
                    if (b.name != 'tiberium' || b.stage < 5){ continue; }
                    lx = (b.x + 0.5)*game.gridSize + game.viewportAdjustX;
                    ly = (b.y + 0.5)*game.gridSize + game.viewportAdjustY;
                    if (lx < x-32 || lx > x+vw+32 || ly < y-32 || ly > y+vh+32){ continue; }
                    var tgr = context.createRadialGradient(lx, ly, 1, lx, ly, 22);
                    tgr.addColorStop(0, 'rgba(90,255,150,'+(0.20 + 0.05*(b.stage/11))+')');
                    tgr.addColorStop(1, 'rgba(40,180,90,0)');
                    context.fillStyle = tgr;
                    context.fillRect(lx-22, ly-22, 44, 44);
                    tg++;
                }
                context.globalAlpha = 1;
                context.restore();
            }
        } else if (amb == 'rain'){
            var gr = context.createLinearGradient(0, y, 0, y+vh);
            gr.addColorStop(0, 'rgba(24,36,58,0.10)');
            gr.addColorStop(1, 'rgba(30,45,70,0.20)');
            context.fillStyle = gr;
            context.fillRect(x, y, vw, vh);
            game.drawRain(x, y, vw, vh);
        }
        // drifting cloud shadows (all ambients)
        game.drawCloudShadows(x, y, vw, vh);
        // subtle vignette to focus the battlefield
        if (game.vignette){
            context.globalAlpha = 1;
            context.drawImage(game.vignette, 0, 0);
        }
    },
    drawRain:function(x, y, vw, vh){
        // Engine v2: persistent drops with two depth layers + splash rings on water
        if (!game.rainDrops){
            game.rainDrops = [];
            for (var k=0; k<fxCap(64); k++){
                game.rainDrops.push({
                    x: Math.random(), y: Math.random(),
                    spd: 0.016 + Math.random()*0.02,
                    len: 6 + Math.random()*7,
                    a: 0.14 + Math.random()*0.18,
                    far: Math.random() < 0.5
                });
            }
        }
        var drops = game.rainDrops;
        if (game.step){
            game.rainT = (game.rainT||0) + 1;
            for (var i=0; i<drops.length; i++){
                var d = drops[i];
                d.y += d.spd * (d.far ? 0.55 : 1);
                d.x += 0.0035 * (d.far ? 0.6 : 1);
                if (d.y > 1.02){
                    d.y = -0.03; d.x = Math.random();
                    // splash where the drop lands, if over water
                    var mg = game.currentLevel ? game.currentLevel.mapGrid : null;
                    if (mg){
                        var wx = Math.floor((game.viewportX + d.x*vw) / game.gridSize);
                        var wy = Math.floor((game.viewportY + vh - 4) / game.gridSize);
                        if (mg[wy] && mg[wy][wx] == 'water' && game.decals.length < fxCap(236)){
                            game.decals.push({t:'splash', x: wx + (d.x*vw % game.gridSize)/game.gridSize - 0.5, y: wy, age:0});
                        }
                    }
                }
            }
        }
        context.beginPath();
        for (var j=0; j<drops.length; j++){
            var dd = drops[j];
            var px = x + dd.x*vw, py = y + dd.y*vh;
            var ll = dd.len * (dd.far ? 0.65 : 1);
            context.moveTo(px, py);
            context.lineTo(px - 1.6, py + ll);
        }
        context.strokeStyle = 'rgba(190,210,235,0.30)';
        context.lineWidth = 1;
        context.stroke();
        // double-strike lightning (same period as the classic flash, softer peak)
        var ph = (game.rainT||0) % 311;
        if (ph == 0){
            context.fillStyle = 'rgba(235,240,255,0.26)';
            context.fillRect(x, y, vw, vh);
        } else if (ph == 2){
            context.fillStyle = 'rgba(235,240,255,0.11)';
            context.fillRect(x, y, vw, vh);
        }
    },
    drawCloudShadows:function(x, y, vw, vh){
        var t = (game.gfxT||0) * 0.004;
        context.save();
        context.globalCompositeOperation = 'multiply';
        for (var i=0; i<3; i++){
            var cx = x + vw*(0.2+0.3*i) + Math.sin(t*0.7 + i*2.1)*vw*0.28;
            var cy = y + vh*(0.3+0.2*i) + Math.cos(t*0.5 + i*1.7)*vh*0.24;
            var r = 96 + 42*Math.sin(t*0.3 + i);
            var g = context.createRadialGradient(cx, cy, 0, cx, cy, r);
            g.addColorStop(0, 'rgba(28,30,42,0.10)');
            g.addColorStop(1, 'rgba(28,30,42,0)');
            context.fillStyle = g;
            context.fillRect(x, y, vw, vh);
        }
        context.restore();
    },
    	// ================= SUPERWEAPONS =================
    	superState:null,
    	aiSuperState:null,
    	superTick:function(){
    	    if (game.state != 'play' || game.paused || !game.currentLevel) return;
    	    var details = game.currentLevel.details;
    	    var team = game.currentLevel.team;
    	    // player weapon charges while an Advanced Power Plant (uplink) stands
    	    if (details.superweapon && game.superState){
    	        var s = game.superState;
    	        var uplink = false;
    	        for (var i=0;i<game.buildings.length;i++){
    	            var b = game.buildings[i];
    	            if (b.team==team && b.name=='advanced-power-plant' && b.status!='build'){ uplink=true; break; }
    	        }
    	        if (uplink && !s.ready){
    	            s.charge++;
    	            if (s.charge >= s.need){
    	                s.ready = true;
    	                sounds.play(details.superweapon=='ion' ? 'ion_cannon_ready' : 'nuclear_weapon_available');
    	            }
    	        }
    	    }
    	    // airstrike charges while a Weapons Factory stands
    	    if (details.airstrike && game.airState){
    	        var av = game.airState;
    	        var pad = false;
    	        for (var i=0;i<game.buildings.length;i++){
    	            var b = game.buildings[i];
    	            if (b.team==team && b.name=='weapons-factory' && b.status!='build'){ pad=true; break; }
    	        }
    	        if (pad && !av.ready){
    	            av.charge++;
    	            if (av.charge >= av.need){
    	                av.ready = true;
    	                sounds.play('airstrike_ready');
    	            }
    	        }
    	    }
    	    // enemy strategic weapon fires while THEIR uplink stands
    	    if (details.aiSuper && game.aiSuperState){
    	        var as = game.aiSuperState;
    	        var eUplink = false;
    	        for (var i=0;i<game.buildings.length;i++){
    	            var b = game.buildings[i];
    	            if (b.team!=team && b.name=='advanced-power-plant'){ eUplink=true; break; }
    	        }
    	        if (eUplink){
    	            as.timer++;
    	            var due = as.launched ? details.aiSuper.interval : details.aiSuper.first;
    	            if (as.timer >= due){
    	                as.timer = 0; as.launched = true;
    	                var tgt = game.pickPlayerTarget();
    	                if (tgt){
    	                    var gx = tgt.x + (tgt.gridWidth?tgt.gridWidth/2:0);
    	                    var gy = tgt.y + (tgt.gridHeight?tgt.gridHeight/2:0);
    	                    if (details.aiSuper.type=='nuke'){
    	                        sounds.play('nuclear_launch_detected');
    	                        sounds.play('nuke_siren');
    	                        setTimeout(function(){ if(game.state=='play'){ game.superStrike('nuke',gx,gy); } }, 4500);
    	                    } else {
    	                        sounds.play('ion_strike_detected');
    	                        setTimeout(function(){ if(game.state=='play'){ game.superStrike('ion',gx,gy); } }, 2000);
    	                    }
    	                }
    	            }
    	        }
    	    }
    	},
    	superStrike:function(type, gx, gy){
    	    var radius = type=='nuke' ? 2.8 : 1.7;
    	    var dmg = type=='nuke' ? 420 : 280;
    	    var hit = function(item, cx, cy){
    	        var dist = Math.pow(Math.pow(cx-gx,2)+Math.pow(cy-gy,2),0.5);
    	        if (dist <= radius + 0.5){
    	            item.hitFlash = 4;
    	            item.health -= Math.round(dmg * (1 - 0.45*Math.min(1,dist/radius)));
    	            if (item.health <= 0){ item.status = 'destroy'; }
    	        }
    	    };
    	    for (var i=game.units.length-1;i>=0;i--){
    	        var u = game.units[i]; hit(u, u.x, u.y);
    	    }
    	    for (var i=game.turrets.length-1;i>=0;i--){
    	        var t = game.turrets[i]; hit(t, t.x+0.5, t.y+0.5);
    	    }
    	    for (var i=game.buildings.length-1;i>=0;i--){
    	        var b = game.buildings[i]; hit(b, b.x+b.gridWidth/2, b.y+b.gridHeight/2);
    	    }
    	    game.superFx.push({type:type, x:gx, y:gy, age:0});
    	    if (game.decals.length < 250){
    	        game.decals.push({t:'scorch', x:gx, y:gy, r:type=='nuke' ? 44 : 24, age:0});
    	    }
    	    for (var db=0; db<fxCap(10); db++){
    	        var dth = Math.random()*2*Math.PI, dv = 0.08+Math.random()*0.12;
    	        game.debris.push({x:gx, y:gy, vx:Math.cos(dth)*dv, vy:Math.sin(dth)*dv, age:0});
    	    }
    	    game.shakeT = type=='nuke' ? 24 : 10;
    	    game.shakeAmp = type=='nuke' ? 7 : 4;
    	    sounds.play(type=='nuke' ? 'explosion_huge' : 'ion_blast');
    	},
    	drawSuperFx:function(){
    	    airsupport.update();
    	    // strategic weapon visuals + targeting reticle (drawn above the fog)
    for (var j=game.superFx.length-1;j>=0;j--){
        var fx = game.superFx[j];
        var life = fx.type=='nuke' ? 52 : 38;
        if (game.step){
            fx.age++;
            if (fx.age > life){ game.superFx.splice(j,1); continue; }
        }
        var px = fx.x*game.gridSize + game.viewportAdjustX;
    	        var py = fx.y*game.gridSize + game.viewportAdjustY;
    	        var t = fx.age/life;
    	        if (fx.type=='ion'){
    	            // orbital beam column
    	            var bw = (1-t)*16 + 2;
    	            context.fillStyle = 'rgba(140,190,255,'+(0.55*(1-t))+')';
    	            context.fillRect(px-bw/2, game.viewportTop, bw, py-game.viewportTop);
    	            context.fillStyle = 'rgba(240,250,255,'+(0.9*(1-t))+')';
    	            context.fillRect(px-bw/6, game.viewportTop, bw/3, py-game.viewportTop);
    	            context.strokeStyle = 'rgba(160,210,255,'+(0.8*(1-t))+')';
    	            context.lineWidth = 2;
    	            context.beginPath(); context.arc(px,py, 6+t*46, 0, 2*Math.PI); context.stroke();
    	            context.beginPath(); context.arc(px,py, 3+t*24, 0, 2*Math.PI); context.stroke();
    	            context.lineWidth = 1;
    	        } else {
    	            if (fx.age < 7){
    	                context.fillStyle = 'rgba(255,255,255,'+(0.75*(1-fx.age/7))+')';
    	                context.fillRect(0,game.viewportTop,LOGIC_W,game.viewportHeight||480);
    	            }
    	            var r = 8 + t*70;
    	            context.beginPath();
    	            context.fillStyle = 'rgba(255,'+Math.floor(170-130*t)+',30,'+(0.6*(1-t))+')';
    	            context.arc(px,py,r,0,2*Math.PI); context.fill();
    	            context.beginPath();
    	            context.fillStyle = 'rgba(255,235,190,'+(0.7*(1-t))+')';
    	            context.arc(px,py,r*0.45,0,2*Math.PI); context.fill();
    	            context.strokeStyle = 'rgba(120,120,120,'+(0.5*(1-t))+')';
    	            context.beginPath(); context.arc(px,py,r*1.35,0,2*Math.PI); context.stroke();
    	        }
    	    }
    	    // charge / launch button
    	    var details = game.currentLevel ? game.currentLevel.details : null;
    	    if (details && details.superweapon && game.superState){
    	        var s = game.superState;
    	        var bx = 6, by = game.viewportTop + 6, bw = 52, bh = 40;
    	        game.superBtnRect = {x:bx,y:by,w:bw,h:bh};
    	        var icon = sidebar.superIcons ? sidebar.superIcons[details.superweapon] : null;
    	        context.fillStyle = 'rgba(0,0,0,0.65)';
    	        context.fillRect(bx-2,by-2,bw+4,bh+4);
    	        if (icon && icon.width){ context.drawImage(icon, bx, by, bw, bh); }
    	        if (!s.ready){
    	            var frac = Math.min(1, s.charge/s.need);
    	            context.fillStyle = 'rgba(20,20,20,0.72)';
    	            context.fillRect(bx, by, bw, bh*(1-frac));
    	            context.fillStyle = '#ccc';
    	            context.font = '9px Arial';
    	            context.fillText(Math.floor(frac*100)+'%', bx+2, by+bh-3);
        } else {
            if (game.step) game.blink++;
            var on = (game.blink % 30) < 18;
            context.strokeStyle = on ? '#ffd24a' : '#7a6a30';
    	            context.lineWidth = 2;
    	            context.strokeRect(bx-1, by-1, bw+2, bh+2);
    	            context.lineWidth = 1;
    	            context.fillStyle = '#ffd24a';
    	            context.font = '9px Arial';
    	            context.fillText(s.targeting ? 'SELECT TARGET' : 'READY', bx+2, by+bh-3);
    	        }
    	        // targeting reticle follows the cursor
    	        if (s.targeting && mouse.insideCanvas){
    	            var rad = (details.superweapon=='nuke' ? 2.8 : 1.7) * game.gridSize;
    	            context.strokeStyle = details.superweapon=='nuke' ? 'rgba(255,80,50,0.9)' : 'rgba(140,190,255,0.9)';
    	            context.beginPath(); context.arc(mouse.x, mouse.y, rad, 0, 2*Math.PI); context.stroke();
    	            context.beginPath();
    	            context.moveTo(mouse.x-rad-6, mouse.y); context.lineTo(mouse.x-rad+6, mouse.y);
    	            context.moveTo(mouse.x+rad-6, mouse.y); context.lineTo(mouse.x+rad+6, mouse.y);
    	            context.moveTo(mouse.x, mouse.y-rad-6); context.lineTo(mouse.x, mouse.y-rad+6);
    	            context.moveTo(mouse.x, mouse.y+rad-6); context.lineTo(mouse.x, mouse.y+rad+6);
    	            context.stroke();
    	        }
    	    } else {
    	        game.superBtnRect = null;
    	    }
    	    // airstrike button (below the superweapon slot)
    	    if (details && details.airstrike && game.airState){
    	        var av = game.airState;
    	        var ay = game.viewportTop + 6 + (game.superBtnRect ? 50 : 0);
    	        var abx = 6, abw = 52, abh = 40;
    	        game.airBtnRect = {x:abx,y:ay,w:abw,h:abh};
    	        var aicon = sidebar.superIcons ? sidebar.superIcons[game.currentLevel.team=='gdi'?'orca':'apache'] : null;
    	        context.fillStyle = 'rgba(0,0,0,0.65)';
    	        context.fillRect(abx-2,ay-2,abw+4,abh+4);
    	        if (aicon && aicon.width){ context.drawImage(aicon, abx, ay, abw, abh); }
    	        if (!av.ready){
    	            var afrac = Math.min(1, av.charge/av.need);
    	            context.fillStyle = 'rgba(20,20,20,0.72)';
    	            context.fillRect(abx, ay, abw, abh*(1-afrac));
    	            context.fillStyle = '#ccc';
    	            context.font = '9px Arial';
    	            context.fillText(Math.floor(afrac*100)+'%', abx+2, ay+abh-3);
    	        } else {
    	            var aon = (game.blink % 30) < 18;
    	            context.strokeStyle = aon ? '#8fd0ff' : '#456a8a';
    	            context.lineWidth = 2;
    	            context.strokeRect(abx-1, ay-1, abw+2, abh+2);
    	            context.lineWidth = 1;
    	            context.fillStyle = '#8fd0ff';
    	            context.font = '9px Arial';
    	            context.fillText(av.targeting ? 'SELECT TARGET' : 'READY', abx+2, ay+abh-3);
    	        }
    	        if (av.targeting && mouse.insideCanvas){
    	            context.strokeStyle = 'rgba(140,208,255,0.9)';
    	            context.beginPath(); context.arc(mouse.x, mouse.y, 2.2*game.gridSize, 0, 2*Math.PI); context.stroke();
    	            context.beginPath();
    	            context.moveTo(mouse.x-14, mouse.y); context.lineTo(mouse.x+14, mouse.y);
    	            context.moveTo(mouse.x, mouse.y-14); context.lineTo(mouse.x, mouse.y+14);
    	            context.stroke();
    	        }
    	    } else {
    	        game.airBtnRect = null;
    	    }
    	}
	    
	};
	
		var sidebar = {
	    loaded:true,
	    preloadCount:0,
	    loadedCount:0,
	    preloadImage:preloadImage,
	    tabsImage:null,
	    width:160,
	    visible:true,
	    cash:0,
	    finishDeployingBuilding:function(){
	        if (game.stats){ game.stats.built++; }
	        for (var i=0; i < game.buildings.length; i++) {
	            if(game.buildings[i].name=='construction-yard' && game.buildings[i].team  == game.currentLevel.team){
	                game.buildings[i].status='construct';
	                break;
	            }
	        };
	        if (buildings.types[sidebar.deployBuilding]){
	            game.buildings.push(buildings.add({name:sidebar.deployBuilding,x:mouse.gridX,y:mouse.gridY,status:'build'}));
	        } else {
	            game.turrets.push(turrets.add({name:sidebar.deployBuilding,x:mouse.gridX,y:mouse.gridY,status:'build'}));
	        }
	        
            sounds.play('construction')
	        sidebar.deployMode = false;
            for (var i = this.leftButtons.length - 1; i >= 0; i--){
                this.leftButtons[i].status='';
            }
            sidebar.deployBuilding = null;
	    },
	    finishDeployingUnit:function(unitButton){
	        var constructedAt;
	        for (var i=0; i < game.buildings.length; i++) {
	            if(game.buildings[i].name==unitButton.dependency[0]){
	                constructedAt = game.buildings[i];
	                //game.buildings[i].status='construct';
	                break;
	            }
	        };
	        
	        if (unitButton.type == 'infantry'){
	            if (game.stats){ game.stats.built++; }
	            game.units.push(infantry.add({name:unitButton.name,
	                x:constructedAt.x+constructedAt.gridWidth/2,
	                y:constructedAt.y + constructedAt.gridHeight + 0.5,
	                moveDirection:16,
	                orders:{type:'move',to:{x:Math.floor(constructedAt.x-1+(Math.random()*4)),
	                    y:Math.floor(constructedAt.y+constructedAt.gridHeight+2)}}}));
	        } else if(unitButton.type == 'vehicle'){
	            if (game.stats){ game.stats.built++; }
	            constructedAt.status = 'construct';
	            var vehicle = vehicles.add({name:unitButton.name,x:constructedAt.x+1,
	                y:constructedAt.y + 3,moveDirection:16,turretDirection:16,
	                orders:{type:'move',to:{x:Math.floor(constructedAt.x-1+ (Math.random()*4)),
	                //    orders:{type:'move',to:{x:Math.floor(constructedAt.x-1),
    	                y:Math.floor(constructedAt.y+5)}}});
	            game.units.push(vehicle);   
    	                
    	        //alert(vehicle.orders.to.x + ' '+vehicle.orders.to.y)
    	        
    	                   
	        }
	        //game.buildings.push(buildings.add({name:sidebar.deployBuilding,x:mouse.gridX,y:mouse.gridY,status:'build'}));
            //sounds.play('construction')
	        //sidebar.deployMode = false;
            for (var i = this.rightButtons.length - 1; i >= 0; i--){
                if(this.rightButtons[i].dependency[0] == unitButton.dependency[0]){
                    this.rightButtons[i].status='';
                }
            }
            sidebar.deployBuilding = null;
	    },
	    hoveredButton:function(){
	        var clickY = mouse.y - sidebar.top;
	        var clickX = mouse.x;
            if (clickY>=165 && clickY <= 455){
                var buttonPosition = 0;
                for (var i=0; i < 6; i++) {
    	            if (clickY >= 165+i*48 && clickY <= 165+i*48+48){
    	                buttonPosition = i;
    	                break;
    	            }
    	        }
                var buttonSide,buttonPressedIndex,buttons;
                if (clickX>=500 && clickX<=564){
                    buttonSide = 'left';
                    buttonPressedIndex = this.leftButtonOffset + buttonPosition;
                    buttons = sidebar.leftButtons;
                } else  if (clickX>=570 && clickX <= 634){
                    buttonSide = 'right';
                    buttonPressedIndex = this.rightButtonOffset + buttonPosition;
                    buttons = sidebar.rightButtons;
                }
                if (buttons && buttons.length > buttonPressedIndex){
                    var buttonPressed = buttons[buttonPressedIndex];
                    return buttonPressed;
                }
            }
	        
	    },
	    click: function(ev,rightClick){
	        // radar click scrolls the viewport
	        var mm = this.minimapRect;
	        if (!rightClick && mouse.x>=mm.x && mouse.x<=mm.x+mm.s && mouse.y>=mm.y && mouse.y<=mm.y+mm.s
	            && game.currentLevel && game.currentLevel.mapImage && game.currentLevel.mapImage.width){
	            var mw = game.currentLevel.mapImage.width, mh = game.currentLevel.mapImage.height;
	            var vw = game.viewportWidth||480, vh = game.viewportHeight||480;
	            var gx = (mouse.x-mm.x)/mm.s*mw, gy = (mouse.y-mm.y)/mm.s*mh;
	            game.viewportX = Math.max(0, Math.min(mw-vw, gx - vw/2));
	            game.viewportY = Math.max(0, Math.min(mh-vh, gy - vh/2));
	            return;
	        }
	        var clickY = mouse.y - this.top;
	        var clickX = mouse.x;
	        //alert(2)
            // press a top button
            if (clickY>=146 && clickY<= 160){
                if (clickX>=485 && clickX <= 530){
                    this.repairMode = !this.repairMode;
                    this.sellMode = this.mapMode = this.deployMode = false;
                    //alert('repair')
                } else if (clickX>=538 && clickX <= 582){
                    this.sellMode = !this.sellMode;
                    this.repairMode = this.mapMode = this.deployMode = false;
                    //alert('map')
                } else if (clickX >=590 && clickX <= 635){
                    this.mapMode = !this.mapMode;
                    this.repairMode = this.sellMode = this.deployMode = false;
                }
                // press a scroll button
            } else if (clickY>=455 && clickY <= 480){
                if (clickX>=500 && clickX<= 530){
                    if (this.leftButtonOffset > 0){
                        this.leftButtonOffset --;
                        sounds.play('button');
                    }
                } else if (clickX>=532 && clickX<= 562){
                    if (this.leftButtonOffset+6 < this.leftButtons.length){
                        this.leftButtonOffset++;
                        sounds.play('button');
                    }
    	        } else if (clickX>=570 && clickX<= 600){
                    if (this.rightButtonOffset > 0){
                        this.rightButtonOffset --;
                        sounds.play('button');
                    }
    	        } else if (clickX>=602 && clickX<= 632){
                    if (this.rightButtonOffset+6 < this.rightButtons.length){
                        this.rightButtonOffset++;
                        sounds.play('button');
                    }
    	        }
    	        // Press a unit icon
            } else if (clickY>=165 && clickY <= 455){
                var buttonPosition = 0;
                for (var i=0; i < 6; i++) {
    	            if (clickY >= 165+i*48 && clickY <= 165+i*48+48){
    	                buttonPosition = i;
    	                break;
    	            }
    	        }
                var buttonSide,buttonPressedIndex,buttons;
                if (clickX>=500 && clickX<=564){
                    buttonSide = 'left';
                    buttonPressedIndex = this.leftButtonOffset + buttonPosition;
                    buttons = this.leftButtons;
                } else  if (clickX>=570 && clickX <= 634){
                    buttonSide = 'right';
                    buttonPressedIndex = this.rightButtonOffset + buttonPosition;
                    buttons = this.rightButtons;
                }
                if (buttons && buttons.length > buttonPressedIndex){
                    var buttonPressed = buttons[buttonPressedIndex];
                    if (buttonPressed.status == '' && !rightClick){
                        //this.buildList.push ({side:'left',counter:0,name:this.leftButtons[buttonPressed].name,buttonPressed:buttonPressed});        
                        // Disable all other buttons with same dependency
                       // if(buttonPressed.cost <= sidebar.cash) {
                            for (var i = buttons.length - 1; i >= 0; i--){
                                if(buttons[i].dependency[0] == buttonPressed.dependency[0]){
                                    buttons[i].status='disabled';
                                }
                            };
                            buttonPressed.status = 'building';
                            buttonPressed.counter = 0; 
                            buttonPressed.spent = buttonPressed.cost; 
                            sounds.play('building');
                        //} else {
                        //    sounds.play('insufficient_funds');
                        //}
                    } else if (buttonPressed.status == 'building' && !rightClick){    
                        sounds.play('not_ready');
                    }else if (buttonPressed.status == 'building' && rightClick){
                        buttonPressed.status = 'hold';
                        sounds.play('on_hold');
                    } else if (buttonPressed.status == 'hold' && !rightClick){
                        buttonPressed.status = 'building';
                        sounds.play('building');
                    } else if ((buttonPressed.status == 'hold'  ||buttonPressed.status == 'ready')&& rightClick){
                            buttonPressed.status = '';
                            sounds.play('cancelled');
                            sidebar.cash += buttonPressed.cost-buttonPressed.spent;
                            for (var i = buttons.length - 1; i >= 0; i--){
                                buttons[i].status='';
                            };     
                    } else if (buttonPressed.status == 'ready' && !rightClick){
                        if (buttonPressed.type =='building'){
                            sidebar.deployMode = true;
                            //alert('deploy')
                    	    this.repairMode = this.sellMode = this.mapMode = false;
                            sidebar.deployBuilding = buttonPressed.name;
                        }
                    } else if (buttonPressed.status=='disabled'){
                        sounds.play('building_in_progress');
                    }

                }            
            }
	    },
	    allButtons:[],
	    leftButtons:[],
	    rightButtons:[],
	    checkDependency: function(){
	        //alert(this.allButtons.length);
	        for (var i = 0; i <this.allButtons.length ; i++){
	            var button = this.allButtons[i];
	            
	            // Campaign: buttons not yet authorized for this mission are hidden
	            if (game.currentLevel && game.currentLevel.build
	                && game.currentLevel.build.indexOf(button.name) == -1){
	                continue;
	            }
	            
	            var dependenciesSatisfied = true;
	            //alert(button.dependency.length);
	            for (var j = button.dependency.length - 1; j >= 0; j--){
	                var found = false;
	                var dependency = button.dependency[j];
	                for (var k = game.buildings.length - 1; k >= 0; k--){
	                    var building = game.buildings[k];
	                    if(building.name == dependency 
	                        && building.status != 'build'
	                        && building.life != 'ultra-damaged'
	                        && building.team == game.currentLevel.team
	                     ){
	                        found=true;
	                        //alert(building.name)
	                        break;
	                    }
	                }; 
	                
	                if(!found){
                        dependenciesSatisfied = false;
                        break;
                    }
	            };
	
	            
	            if(button.type=='building'){
	                    //check left side
	                var buttonFound=false;
	                var foundIndex;
	                
                    for (var j = this.leftButtons.length - 1; j >= 0; j--){
                        if(this.leftButtons[j].name == button.name){
                            buttonFound = true;
                            
                            foundIndex = j;
                            break;
                        } else
                        {
                            //alert(button.name + ",lb="+this.leftButtons[j].name)
                        }
                    };
                    //alert(dependenciesSatisfied +" " + buttonFound + '  '+button.name + ' at index' + foundIndex)
                    if (dependenciesSatisfied && !buttonFound){
                        this.leftButtons.push(button);
                        button.status = '';
                        button.counter = 0;
                        //button.cost = buildings.types[button.name].cost;
                        button.speed =  this.buildSpeedMultiplier/button.cost;
                        sounds.play('new_construction_options');
                        sidebar.visible = true;
                    } else if (buttonFound && !dependenciesSatisfied){
                        if (this.leftButtons[foundIndex].status == 'building' 
                        || this.leftButtons[foundIndex].status == 'hold' 
                        || this.leftButtons[foundIndex].status == 'ready'){
                            for (var j = this.leftButtons.length - 1; j >= 0; j--){
                                this.leftButtons[j].status='';
                            }   
                        }
                        this.leftButtons.splice(foundIndex,1);
                        this.leftButtonOffset = 0;
                    }
	            } else if (button.type=='infantry' || button.type == 'vehicle') {
	                //check right side buttons
	                var buttonFound=false;
	                var foundIndex;
	                
                    for (var j = this.rightButtons.length - 1; j >= 0; j--){
                        if(this.rightButtons[j].name == button.name){
                            buttonFound = true;
                            foundIndex = j;
                            break;
                        }
                    };
                    
                    if (dependenciesSatisfied && !buttonFound){
                        this.rightButtons.push(button);
                        button.status = '';
                        button.counter = 0;
                        
                        /*switch (button.type){
                            case 'infantry':
                                button.cost = 100;//infantry.types[button.name].cost;
                                break;
                            default:
                                button.cost = 0;
                                break;
                        }
                        */
                        button.speed = this.buildSpeedMultiplier/button.cost;
                        sounds.play('new_construction_options');
                    } else if (buttonFound && !dependenciesSatisfied){
                        if (this.rightButtons[foundIndex].status == 'building' 
                        || this.rightButtons[foundIndex].status == 'hold' 
                        || this.rightButtons[foundIndex].status == 'ready'){
                            for (var j = this.rightButtons.length - 1; j >= 0; j--){
                                if(this.rightButtons[j].dependency[0] == this.rightButtons[foundIndex].dependency[0])
                                this.rightButtons[j].status='';
                            }   
                        }               
                        this.rightButtons.splice(foundIndex,1);
                        this.rightButtonOffset = 0;
                    }                 
	            }
	            
	        };
	       
	    },
	    load:function(){
	        this.tabsImage = this.preloadImage('sidebar/tabs.png');
	        this.sidebarImage = this.preloadImage('sidebar/sidebar.png');
	        this.primaryBuildingImage = this.preloadImage('sidebar/primary.png');
	        this.readyImage = this.preloadImage('sidebar/ready.png');
	        this.holdImage = this.preloadImage('sidebar/hold.png');
	        this.placementWhiteImage = this.preloadImage('sidebar/placement-white.gif');
	        this.placementRedImage = this.preloadImage('sidebar/placement-red.gif');
	        this.powerIndicator = this.preloadImage('sidebar/power/power_indicator2.png');
	        this.messageBox = this.preloadImage('sidebar/message_box.jpg');
	        
	        this.repairButtonPressed = this.preloadImage('sidebar/buttons/repair-pressed.png');
	        this.sellButtonPressed = this.preloadImage('sidebar/buttons/sell-pressed.png');
	        
	        this.repairImageBig = this.preloadImage('sidebar/repair-big.png');
	        this.repairImageSmall = this.preloadImage('sidebar/repair-small.png');
	        
	        this.superIcons = {
	            ion: this.preloadImage('sidebar/icons/ion-cannon-icon.png'),
	            nuke: this.preloadImage('sidebar/icons/nuclear-strike-icon.png'),
	            orca: this.preloadImage('sidebar/icons/orca-icon.png'),
	            apache: this.preloadImage('sidebar/icons/apache-icon.png')
	        };
	        game.airImages = {
	            orca: this.preloadImage('units/air/orca.png'),
	            apache: this.preloadImage('units/air/apache.png')
	        };
	        game.shipImage = this.preloadImage('units/air/gunboat.png');
	        
	        this.top = game.viewportTop-2;
	        this.left = LOGIC_W - this.width;
	        var buttonList = [];
	        this.buttonLists = {
	            gdi:[
	            {name:'power-plant',type:'building',cost:300,dependency:['construction-yard']},
	            {name:'advanced-power-plant',type:'building',cost:700,dependency:['construction-yard','power-plant']},
	            {name:'barracks',type:'building',cost:300,dependency:['construction-yard','power-plant']},
	            {name:'refinery',type:'building',cost:2000,dependency:['construction-yard','power-plant']},
	            {name:'tiberium-silo',type:'building',cost:150,dependency:['construction-yard','refinery']},
	            {name:'weapons-factory',type:'building',cost:2000,dependency:['construction-yard','power-plant','refinery']},
	            {name:'guard-tower',type:'building',cost:500,dependency:['construction-yard','barracks']},
	            {name:'minigunner',type:'infantry',cost:100,dependency:['barracks']},
	            {name:'grenadier',type:'infantry',cost:160,dependency:['barracks']},
	            {name:'rocket-soldier',type:'infantry',cost:300,dependency:['barracks']},
	            {name:'jeep',type:'vehicle',cost:400,dependency:['weapons-factory']},
	            {name:'light-tank',type:'vehicle',cost:600,dependency:['weapons-factory']},
	            {name:'medium-tank',type:'vehicle',cost:800,dependency:['weapons-factory']},
	            {name:'mammoth-tank',type:'vehicle',cost:1500,dependency:['weapons-factory','advanced-power-plant']},
	            {name:'apc',type:'vehicle',cost:700,dependency:['weapons-factory','barracks']},
	            {name:'harvester',type:'vehicle',cost:1400,dependency:['weapons-factory','refinery']},
	            {name:'vtol-gunship',type:'vehicle',cost:1200,dependency:['weapons-factory']}
	            ],
	            nod:[
	            {name:'power-plant',type:'building',cost:300,dependency:['construction-yard']},
	            {name:'advanced-power-plant',type:'building',cost:700,dependency:['construction-yard','power-plant']},
	            {name:'hand-of-nod',type:'building',cost:300,dependency:['construction-yard','power-plant']},
	            {name:'refinery',type:'building',cost:2000,dependency:['construction-yard','power-plant']},
	            {name:'tiberium-silo',type:'building',cost:150,dependency:['construction-yard','refinery']},
	            {name:'weapons-factory',type:'building',cost:2000,dependency:['construction-yard','power-plant','refinery']},
	            {name:'gun-turret',type:'building',cost:600,dependency:['construction-yard','hand-of-nod']},
	            {name:'minigunner',type:'infantry',cost:100,dependency:['hand-of-nod']},
	            {name:'rocket-soldier',type:'infantry',cost:300,dependency:['hand-of-nod']},
	            {name:'buggy',type:'vehicle',cost:300,dependency:['weapons-factory']},
	            {name:'light-tank',type:'vehicle',cost:600,dependency:['weapons-factory']},
	            {name:'flame-tank',type:'vehicle',cost:800,dependency:['weapons-factory']},
	            {name:'apc',type:'vehicle',cost:700,dependency:['weapons-factory','hand-of-nod']},
	            {name:'harvester',type:'vehicle',cost:1400,dependency:['weapons-factory','refinery']},
	            {name:'vtol-gunship',type:'vehicle',cost:1200,dependency:['weapons-factory']},
	            {name:'obelisk',type:'building',cost:1500,dependency:['construction-yard','advanced-power-plant']}
	            ]
	        };
	        // preload every icon used by either faction
	        this.iconImages = {};
	        for (var f in this.buttonLists){
	            for (var i=0; i<this.buttonLists[f].length; i++){
	                var nm = this.buttonLists[f][i].name;
	                if (!this.iconImages[nm]){
	                    this.iconImages[nm] = (nm=='vtol-gunship') ? makeVtolIcon() : this.preloadImage('sidebar/icons/'+nm+'-icon.png');
	                }
	            }
	        }
	        this.allButtons = [];
	        
	        for (var i=0; i < buttonList.length; i++) {
	           var button = buttonList[i];
	           this.allButtons.push({
	                name:button.name, 
	                image:(button.name=='vtol-gunship') ? this.iconImages['vtol-gunship'] : this.preloadImage('sidebar/icons/'+button.name+'-icon.png'),
	                type:button.type,
	                status:'',
	                cost:button.cost,
	                dependency:button.dependency
	            });
	        }
	       
	    },
	    minimapRect:{x:488,y:60,s:144},
	    drawMinimap:function(){
	        // OpenRA-style radar: terrain, blips, fog and the viewport frame
	        if (!game.currentLevel || !game.currentLevel.mapImage || !game.currentLevel.mapImage.width) return;
	        var r = this.minimapRect;
	        var mw = game.currentLevel.mapImage.width, mh = game.currentLevel.mapImage.height;
	        context.fillStyle = '#000';
	        context.fillRect(r.x-3, r.y-3, r.s+6, r.s+6);
	        context.drawImage(game.currentLevel.mapImage, 0, 0, mw, mh, r.x, r.y, r.s, r.s);
	        var sc = r.s/31;
	        var dot = function(gx, gy, team, sz){
	            context.fillStyle = team=='nod' ? '#ff4030' : '#ffd24a';
	            context.fillRect(r.x + gx*sc - sz/2, r.y + gy*sc - sz/2, sz, sz);
	        };
	        for (var i=0;i<game.buildings.length;i++){
	            var b = game.buildings[i];
	            dot(b.x + b.gridWidth/2, b.y + b.gridHeight/2, b.team, 4);
	        }
	        for (var i=0;i<game.turrets.length;i++){
	            var t = game.turrets[i];
	            dot(t.x + 0.5, t.y + 0.5, t.team, 3);
	        }
	        for (var i=0;i<game.units.length;i++){
	            var u = game.units[i];
	            dot(u.x, u.y, u.team, 2);
	        }
	        if (!game.debugMode){
	            context.drawImage(fog.fogCanvas, 0, 0, fog.canvasWidth, fog.canvasHeight, r.x, r.y, r.s, r.s);
	        }
	        // Engine v3: rain static - radar noise + rolling interference band in storms
        if (game.currentLevel.ambient == 'rain'){
            context.fillStyle = 'rgba(190,220,255,0.12)';
            for (var k=0; k<26; k++){
                var nx = r.x + Math.floor(((game.gfxT||0)*7 + k*131) % 144);
                var ny = r.y + Math.floor(((game.gfxT||0)*11 + k*97) % 144);
                context.fillRect(nx, ny, 2, 1);
            }
            context.fillStyle = 'rgba(0,0,0,0.14)';
            context.fillRect(r.x, r.y + Math.floor(((game.gfxT||0)*3) % 144), r.s, 2);
        }
        // viewport frame
	        context.strokeStyle = 'rgba(255,255,255,0.85)';
	        context.strokeRect(
	            r.x + game.viewportX/mw*r.s,
	            r.y + game.viewportY/mh*r.s,
	            (game.viewportWidth||480)/mw*r.s,
	            (game.viewportHeight||480)/mh*r.s);
	        context.strokeStyle = '#4a5a48';
	        context.strokeRect(r.x-1, r.y-1, r.s+2, r.s+2);
	    },
	    applyFaction:function(team){
	        // rebuild the construction options for the faction being played
	        this.allButtons = [];
	        var list = this.buttonLists[team] || this.buttonLists.gdi;
	        for (var i=0; i<list.length; i++){
	            var b = list[i];
	            this.allButtons.push({
	                name:b.name,
	                image:this.iconImages[b.name],
	                type:b.type,
	                status:'',
	                cost:b.cost,
	                dependency:b.dependency
	            });
	        }
	    },
	    
	    textBrightness:0,
	    textBrightnessDelta:-0.1, 
	    drawButtonLabel: function(labelImage,x,y){
	        var labelOffsetX = this.iconWidth/2 - labelImage.width/2;
    	    var labelOffsetY=this.iconHeight/2;
	        //context.fillStyle = 'rgba(255,255,255,'+this.textBrightness+')';
	        //context.fillText(label,x+ labelOffsetX,y+labelOffsetY);
	        //asdf
	        context.globalAlpha = this.textBrightness;
            context.drawImage(labelImage,x+labelOffsetX,y+labelOffsetY);
            context.globalAlpha = 1;
	    },
	    drawButtonCost: function(cost,x,y){
	        var costOffsetX = 35;
    	    var costOffsetY=10;
	        context.fillStyle = 'white';
	        context.fillText(" "+cost,x+ costOffsetX,y+costOffsetY);
	        //alert(cost+","+(x+costOffsetX)+","+(y+costOffsetY));
	    },
	    iconWidth:64,
	    iconHeight:48,
	    leftButtonOffset:0,
	    rightButtonOffset:0,
	    buildSpeedMultiplier :300, 	    
	    drawButton:function(side,index){ //side is left or right; index is 0 to 5
	        var buttons = (side=='left')?this.leftButtons:this.rightButtons;
	        var offset = (side=='left')?this.leftButtonOffset:this.rightButtonOffset;
	        var button = buttons[index+offset];
	        var xOffset = (side == 'left')?500:570;
	        var yOffset = 165+this.top+index*this.iconHeight;
            
	        context.drawImage(button.image,xOffset,yOffset);
	        if (button.status == 'ready'){
                this.drawButtonLabel(this.readyImage,xOffset,yOffset);
	        } else if (button.status == 'disabled'){
                context.fillStyle = 'rgba(200,200,200,0.6)';
                context.fillRect(xOffset,yOffset,this.iconWidth,this.iconHeight);         
	        } else if (button.status == 'building'){
	            spriteContext.clearRect(0,0,this.iconWidth,this.iconHeight);
	            spriteContext.fillStyle = 'rgba(200,200,200,0.6)';
                spriteContext.beginPath();
                spriteContext.moveTo(this.iconWidth/2,this.iconHeight/2);
                spriteContext.arc(this.iconWidth/2,this.iconHeight/2,40,Math.PI*2*button.counter/100-Math.PI/2,-Math.PI/2);
                spriteContext.moveTo(this.iconWidth/2,this.iconHeight/2);
                spriteContext.fill();
                context.drawImage(spriteCanvas,0,0,this.iconWidth,this.iconHeight,xOffset,yOffset,this.iconWidth,this.iconHeight);
                //alert(button.speed) 
	        } else if (button.status == 'hold'){
	            spriteContext.clearRect(0,0,this.iconWidth,this.iconHeight);
	            spriteContext.fillStyle = 'rgba(100,100,100,0.6)';
                spriteContext.beginPath();
                spriteContext.moveTo(this.iconWidth/2,this.iconHeight/2);
                spriteContext.arc(this.iconWidth/2,this.iconHeight/2,40,Math.PI*2*button.counter/100-Math.PI/2,-Math.PI/2);
                spriteContext.moveTo(this.iconWidth/2,this.iconHeight/2);
                spriteContext.fill();
                context.drawImage(spriteCanvas,0,0,this.iconWidth,this.iconHeight,xOffset,yOffset,this.iconWidth,this.iconHeight);
                
	            this.drawButtonLabel(this.holdImage,xOffset,yOffset);
	        }    
	    },
	    processButton:function(side,index){ //side is left or right; index is 0 to 5
	        var buttons = (side=='left')?this.leftButtons:this.rightButtons;
	        var offset = 0;// (side=='left')?this.leftButtonOffset:this.rightButtonOffset;
	        var button = buttons[index+offset];
	        var xOffset = (side == 'left')?500:570;
	        var yOffset = 165+this.top+index*this.iconHeight;
            if (button.status == 'building'){
                if (this.cash==0){
                    if (!this.insufficientFunds){
                        sounds.play('insufficient_funds');
                        this.insufficientFunds = true;
                    }
                    return;
                }
                this.insufficientFunds = false;
                
                if (this.cash< Math.round(button.cost * button.speed/100)){
                    button.counter += button.speed*this.cash/Math.round(button.cost * button.speed/100);
                    button.spent -= this.cash;
                    this.cash = 0;
                    return;
                }
                
	            button.counter += button.speed;
	            button.spent -= Math.round(button.cost * button.speed/100);
 	            this.cash -= Math.round(button.cost * button.speed/100);
                if (button.counter>99){
                    this.cash -= button.spent;
                    button.status = 'ready';
                    if(side == 'left'){
                        sounds.play('construction_complete');
                    } else {
                        if(button.type=='infantry' || button.type=='vehicle'){
                            sounds.play('unit_ready')
                            this.finishDeployingUnit(button);
                        }
                    }
                }  
	        }    
	    },
	    powerOut:0,
	    powerIn:0,
	    lowPowerMode:false,
	    powerScale:4,
	    checkPower: function(){
	        var offsetX = this.left;
	        var offsetY = this.top+160;
	        var barHeight = 320;
	        var barWidth = 20;
	        
	        this.powerOut = 0;
	        this.powerIn = 0;
            for (var k = game.buildings.length - 1; k >= 0; k--){
                var building = game.buildings[k];
                if (building.powerIn && building.team == game.currentLevel.team){
                    this.powerIn += building.powerIn;
                }
                if (building.powerOut && building.team == game.currentLevel.team){
                    this.powerOut += building.powerOut;
                }
            };
            
            //alert(this.powerGreen);
            
            var red = 'rgba(174,52,28,0.7)';
            //var red = 'rgba(240,75,35,0.6)';
            var orange = 'rgba(250,100,0,0.6)';
            //var green = 'rgba(48,85,44,0.6)';
            var green = 'rgba(84,252,84,0.3)';
            
            
            
            //context.drawImage(this.powerRed,offsetX,offsetY+barHeight-this.powerOut/this.powerScale);
            if (this.powerOut/this.powerIn >= 1.1){
                context.fillStyle=green;//'rgba(100,200,0,0.3)';
                this.lowPowerMode = false;
            } else if (this.powerOut /this.powerIn >= 1){ 
                context.fillStyle=orange;
                this.lowPowerMode = false;
            } else if (this.powerOut < this.powerIn){
                context.fillStyle=red;
                if(this.lowPowerMode == false){
                    sounds.play('low_power')
                } 
                this.lowPowerMode = true;
                
            }
            context.fillRect(offsetX+8,offsetY+barHeight-this.powerOut/this.powerScale,barWidth-14,this.powerOut/this.powerScale);
            context.drawImage(this.powerIndicator,offsetX,offsetY+barHeight-this.powerIn/this.powerScale);
            
	    },	    
	    
	    draw:function(){
	        context.drawImage(this.tabsImage,0,this.top-this.tabsImage.height+2);
	        context.fillStyle = 'lightgreen';
	        context.font = '12px "Command and Conquer"';
	        // convert the cash score to a string and space separate to pirnt it proerly
	        var c = (this.cash+'').split('').join(' ');
	        context.fillText(c,400 -c.length*5/2,31);
	        
	        
	        
	        this.checkDependency();
	        
	        this.textBrightness = this.textBrightness + this.textBrightnessDelta;
	        if (this.textBrightness <0){
	            this.textBrightness = 1;
	        }
	        
             for (var i=0; i < this.leftButtons.length; i++) {
                 this.processButton('left',i);       
             }
             for (var i=0; i < this.rightButtons.length; i++) {
                 this.processButton('right',i);	            
             }
             
	         if(this.visible){
	            context.drawImage(this.sidebarImage,this.left,this.top);
	            
	            if (this.repairMode){
    	            context.drawImage(this.repairButtonPressed,this.left+4,this.top+145);
    	        }
    	        if (this.sellMode){
    	            context.drawImage(this.sellButtonPressed,this.left+57,this.top+145);
    	        }
	            this.checkPower();
                var maxLeft = this.leftButtons.length > 6 ? 6:this.leftButtons.length;
                for (var i=0; i < maxLeft; i++) {
                    this.drawButton('left',i);       
                }
                var maxRight = this.rightButtons.length > 6 ? 6:this.rightButtons.length;
                for (var i=0; i < maxRight; i++) {
                    this.drawButton('right',i);	            
                }
	            this.drawMinimap();
	        }
	        
	        context.clearRect(0,game.viewportTop+game.viewportHeight,LOGIC_W,30);
	    }
	    
	}
	
	var ai = {
	    team:'nod',
	    cash:0	    
	}
	
	var buildings = {
	    types:[],
	    buildingDetails: {
	        'construction-yard':{
	            name:'construction-yard',
	            label:'Construction Yard',
	            type:'building',
	            powerIn:15,
        	    powerOut:30,
        	    cost:5000,
        	    sight:3,
        	    hitPoints:400,
        	    imagesToLoad:[
        	        {name:'build',count:32},
        	        {name:"damaged",count:4},
        	        {name:'damaged-construct',count:20},
        	        {name:"healthy",count:4},
        	        {name:'healthy-construct',count:20},
        	        {name:"ultra-damaged",count:1}],       
        	    gridShape: [
        	        [1,1,1],
        	        [1,1,1]]
	        },
	        'refinery':{
	            name:'refinery',
	            label:'Tiberium Refinery',
	            type:'building',
	            powerIn:40,
        	    powerOut:10,
        	    cost:2000,
        	    tiberiumStorage:1000,
        	    sight:4,
        	    hitPoints:450,
        	    imagesToLoad:[
        	        {name:'build',count:20},
        	        {name:"damaged",count:12},
        	        {name:'damaged-unload',count:18},
        	        {name:"healthy",count:12},
        	        {name:'healthy-unload',count:18},
        	        {name:"ultra-damaged",count:1}],      	        
        	    gridShape: [
        	        [1,1,1],
        	        [1,1,1],
        	        [1,1,1]]
	        },
	        'barracks':{
    	        name:'barracks',
    	        label:'Barracks',
    	        type:'building',
    	        powerIn:20,
    	        cost:300,
    	        sight:3,
    	        hitPoints:400,
    	        imagesToLoad:[
        	        {name:'build',count:20},
        	        {name:"damaged",count:10},
        	        {name:"healthy",count:10},
        	        {name:"ultra-damaged",count:1}],
    	        gridShape: [[1,1],
    	                    [1,1]]
         
    	    },
    	    'power-plant':{
                name:'power-plant',
    	        label:'Power Plant',
    	        type:'building',
    	        powerOut:100,
    	        cost:300,
    	        sight:2,
    	        hitPoints:200,
    	        imagesToLoad:[
        	        {name:'build',count:20},
        	        {name:"damaged",count:4},
        	        {name:"healthy",count:4},
        	        {name:"ultra-damaged",count:1}],
    	        gridShape: [[1,0],
    	                    [1,1]]          
    	    },	    
    	    'advanced-power-plant':{
                name:'advanced-power-plant',
    	        label:'Advanced Power Plant',
    	        type:'building',
    	        powerOut:200,
    	        cost:700,
    	        sight:2,
    	        hitPoints:300,
    	        imagesToLoad:[
        	        {name:'build',count:20},
        	        {name:"damaged",count:4},
        	        {name:"healthy",count:4},
        	        {name:"ultra-damaged",count:1}],
    	        gridShape: [[1,0],
    	                    [1,1]]          
    	    },
    	    'tiberium-silo':{
                name:'tiberium-silo',
    	        label:'Tiberium Silo',
    	        type:'building',
    	        powerIn:10,
    	        cost:150,
    	        sight:2,
    	        hitPoints:150,
    	        imagesToLoad:[
        	        {name:'build',count:20},
        	        {name:"damaged",count:5},
        	        {name:"healthy",count:5},
        	        {name:"ultra-damaged",count:1}],
    	        gridShape: [[1,1]]          
    	    },
    	    'hand-of-nod':{
                name:'hand-of-nod',
    	        label:'Hand of Nod',
    	        type:'building',
    	        powerIn:20,
    	        cost:300,
    	        sight:3,
    	        hitPoints:400,
    	        imagesToLoad:[
        	        {name:'build',count:20},
        	        {name:"damaged",count:1},
        	        {name:"healthy",count:1},      
        	        {name:"ultra-damaged",count:1}],
    	        gridShape: [[0,0],
    	                    [1,1],
    	                    [1,1]]          
    	    }, 	    
    	    'weapons-factory':{
                name:'weapons-factory',
    	        label:'Weapons Factory',
    	        type:'building',
    	        powerIn:30,
    	        cost:2000,
    	        sight:3,
    	        hitPoints:200,
    	        imagesToLoad:[
        	        {name:'build',count:20},
        	        {name:"damaged",count:1},
        	        {name:'damaged-base',count:1},
        	        {name:'damaged-construct',count:9},
        	        
        	        {name:"healthy",count:1},
        	        {name:'healthy-base',count:1},
        	        {name:'healthy-construct',count:9},
        	        {name:"ultra-damaged",count:0},
                    {name:'ultra-damaged-base',count:1}
        	        ],
    	        gridShape: [[1,1,1],
    	                    [1,1,1],
    	                    [1,1,1]]               
    	    }
	    },
	    preloadImage:preloadImage,
	    loadImageArray:loadImageArray,
	    preloadCount:0,
	    loadedCount:0,
	    draw:function(){
	        
            var teamYOffset = 0;  
            if (this.team == 'nod' || this.factionRow == 'nod'){ // faction colors are absolute (Nod = row 2)
               teamYOffset = this.pixelHeight;
            }
            
            //First draw the bottom grass
        context.drawImage(this.bibImage,this.x*game.gridSize +game.viewportAdjustX,(this.y+this.gridHeight-1)*game.gridSize+game.viewportAdjustY);
        // Engine v2: soft ambient-occlusion contact shadow at the structure base
        if (game.shadowSprite){
            var bw2 = this.gridShape[0].length*game.gridSize;
            context.drawImage(game.shadowSprite,
                this.x*game.gridSize + game.viewportAdjustX - 2,
                (this.y+this.gridHeight)*game.gridSize + game.viewportAdjustY - 7,
                bw2 + 4, 9);
        }

	        

	        
        var life = this.getLife();
        // battle damage: smoke plumes, and fire when critical (emitted once per tick)
        if (game.step && this.life != 'healthy' && game.smoke && game.smoke.length < fxCap(140) && Math.random() < (this.life=='ultra-damaged' ? 0.16 : 0.05)){
	            game.smoke.push({
	                x: this.x + 0.4 + Math.random()*(this.gridWidth-0.6),
	                y: this.y + 0.3 + Math.random()*(this.gridHeight-0.6),
	                age: 0, drift: (Math.random()-0.5)*0.02,
	                fire: this.life=='ultra-damaged' && Math.random()<0.5
	            });
	        }
	        // Engine v3: one-time scorch decal when a structure burns down
	        if (game.step && this.life == 'ultra-damaged' && !this.scorched){
	            this.scorched = true;
	            if (game.decals && game.decals.length < 240){
	                game.decals.push({t:'scorch', x:this.x + (this.gridWidth||2)/2, y:this.y + (this.gridHeight||2) - 0.4, age:0, r:10 + (this.gridWidth||2)*5});
	            }
	        }
	        if (this.status=="build" || this.status=="sell"){
	            imageCategory = 'build';
	        } else if (this.status ==""||this.life=="ultra-damaged"){
	            imageCategory = this.life;
	        } else {
	            imageCategory = this.life+"-"+this.status;
	        }
            
            
            var imageWidth = this.gridShape[0].length*game.gridSize;
	        var imageHeight = this.sheetHeight || this.spriteImage.height/2;
            
	        // Then draw the base with baseOffset
	        var baseImage = this.spriteArray[this.life+"-base"];
	        if (baseImage && this.status != 'build' && this.status !='sell'){	            
	            context.drawImage(this.spriteCanvas,baseImage.offset*imageWidth,teamYOffset,imageWidth,imageHeight,game.gridSize*(this.x) +game.viewportAdjustX,(this.y)*game.gridSize+game.viewportAdjustY,imageWidth,imageHeight);
	        }
	        
	        
	        // Finally draw the top part with appropriate animation
	        
	        var imageList = this.spriteArray[imageCategory];
	        if(!this.animationIndex){
	            this.animationIndex = 0;
	        }
	        if (imageList.count>=Math.floor(this.animationIndex/this.animationSpeed)){
	            var imageIndex = Math.floor(this.animationIndex/this.animationSpeed);
	            if (this.status =='sell'){
	                imageIndex = imageList.count-1 - Math.floor(this.animationIndex/this.animationSpeed);
	            }   
	            context.drawImage(this.spriteCanvas,(imageList.offset+imageIndex)*imageWidth,teamYOffset,imageWidth,imageHeight,game.gridSize*(this.x) +game.viewportAdjustX,(this.y)*game.gridSize+game.viewportAdjustY,imageWidth,imageHeight);
	        }
	        
	        
        if (game.step) this.animationIndex++;
        if (this.animationIndex/this.animationSpeed >= imageList.count){
            this.animationIndex = 0;
            if (this.name == 'refinery'&& (this.status == "build"||this.status == 'unload')){
	                if (this.status== 'build'){
	                    game.units.push(vehicles.add({name:'harvester',team:this.team,x:this.x+0.5,
        	                y:this.y + 2,moveDirection:14,orders:{type:'harvest',from:this}}));
        	            this.status = ""; 
	                } else {
	                    if (this.harvester.tiberium){
	                        var subtractAmount = this.harvester.tiberium>4?5:this.harvester.tiberium;
	                        if (this.team == game.currentLevel.team){
	                            sidebar.cash += subtractAmount*50;
	                        } else {
	                            ai.cash += subtractAmount;
	                        }
	                        
	                        this.harvester.tiberium -= subtractAmount;
	                    } 
	                    if (!this.harvester.tiberium) {
	                        game.units.push(vehicles.add({name:'harvester',team:this.team,x:this.x+0.5,
            	                y:this.y + 2,health:this.harvester.health,moveDirection:14,orders:{type:'harvest',from:this,to:this.harvester.orders.from}}));
            	                this.harvester = null;  
	                        this.status = ""; 
	                    }	                    
	                }
	                
    	               
	            
	            } else if (this.status == "build" || this.status == "construct"||this.status == "unload"){
	                this.status = "";
	            } 
	            if (this.status == 'sell'){
	                this.status = 'destroy';    
	            }
	        }
	        
	        this.drawSelection();  
	        if (this.repairing){
	            //alert('repairing');
	            context.globalAlpha = sidebar.textBrightness;
	            context.drawImage(sidebar.repairImageBig,(this.x+this.gridShape[0].length/2-1)*game.gridSize+game.viewportAdjustX,(this.y+this.gridShape.length/2-1)*game.gridSize+game.viewportAdjustY);        
	            context.globalAlpha = 1;
	            
                if (this.health >= this.hitPoints){
                    this.repairing = false;
                    this.health = this.hitPoints;
                } else {
                    var cashSpent = 1;
                    if (sidebar.cash>cashSpent){
                        sidebar.cash -= cashSpent;
                        this.health += (cashSpent*2*this.hitPoints/this.cost);
                        //console.log (this.health + " " +2*cashSpent*this.hitPoints/this.cost)     
                    }  
                }
	        }
	            
	    },
	    
	    
	    
	    load:function(name){
	        var details = this.buildingDetails[name];
	        var buildingType = {};
	        buildingType.defaults = {
	            type:'building',
	            draw: buildings.draw,
	            underPoint: underPoint,
	            drawSelection: drawSelection,
	            getLife:getLife,
	            animationSpeed:2,
	            status: "",
	            health:details.hitPoints,
	            gridHeight: details.gridShape.length,
	            gridWidth: details.gridShape[0].length,
	            pixelHeight: details.gridShape.length*game.gridSize,
	            pixelWidth: details.gridShape[0].length*game.gridSize,
	            bibImage: this.preloadImage('buildings/bib/bib-'+details.gridShape[0].length+'.gif'),
	            pixelOffsetX:0,
        	    pixelOffsetY:0,
	            pixelTop:0,
	            pixelLeft:0
	             
	        }
	        
	        this.loadSpriteSheet(buildingType,details,'buildings');

	        $.extend(buildingType,details);
	        this.types[name]=buildingType;
	    },
	    loadSpriteSheet:loadSpriteSheet,
	    add:function(details){
	        var newBuilding = {};
            newBuilding.team = game.currentLevel.team;
            //alert(game.currentLevel.team)
	        var name = details.name;
            $.extend(newBuilding,this.types[name].defaults);
	        $.extend(newBuilding,this.types[name]);
	        $.extend(newBuilding,details);
	        
	        return newBuilding;
	    }
	    
	    
	};
	
	function loadSpriteSheet(forObject,details,from){ 
	    if (details.procedural){   // Engine v3: fully procedural unit (VTOL, mine) - no sprite sheet file
	        forObject.spriteCanvas = document.createElement('canvas');
	        forObject.spriteCanvas.width = 1; forObject.spriteCanvas.height = 1;
	        forObject.spriteArray = {};
	        forObject.spriteCount = 0;
	        return;
	    }
	    forObject.spriteCanvas = document.createElement('canvas');
	    forObject.spriteImage = this.preloadImage
	        (from+'/'+details.name+'-sprite-sheet-teams.png',
	        function() {
	            transformSpriteSheet(forObject,details);
	        });
	    forObject.spriteArray = [];
        forObject.spriteCount = 0;
        for (var i=0; i < details.imagesToLoad.length; i++){
            var constructImageCount = details.imagesToLoad[i].count; 
            var constructImageName = details.imagesToLoad[i].name;
            forObject.spriteArray[constructImageName] = 
            {name:constructImageName,count:constructImageCount,offset:forObject.spriteCount};
	        forObject.spriteCount += constructImageCount;        
        }     
	}
	
	function transformSpriteSheet(forObject,details){
	    // Team variants are precomputed by tools/gen_team_sheets.py
	    // (row 1 = base faction, row 2 = enemy recolor). No getImageData
	    // needed, so the game also runs from file:// with a double-click.
	    forObject.spriteCanvas.width = forObject.spriteImage.width;
	    forObject.spriteCanvas.height = forObject.spriteImage.height;
	    forObject.sheetHeight = forObject.spriteImage.height/2;
	    var spriteContext = forObject.spriteCanvas.getContext('2d');
	    spriteContext.drawImage(forObject.spriteImage,0,0);
	}
	
	
	var infantry = {
	    types:[],
	    loaded:true,
	    infantryDetails: {
	        'minigunner':{
	            name:'minigunner',
	            label:'Minigunner',
	            type:'infantry',
	            turnSpeed:12,
	            speed:9,
	            cost:100,
	            sight:3,
	            hitPoints:50,
	            primaryWeapon:1,
	            reloadTime:600,
	            damage:3,
	            fireSound:'machine_gun',
	            moveImageCount:32,
	            imagesToLoad:[{name:'move',count:32}],
	            pixelWidth:16,
	            pixelHeight:16,
	            pixelOffsetX:-8,
	            pixelOffsetY:-8,
	            collisionRadius:3,
	            softCollisionRadius:5
	        },
	        'grenadier':{
	            name:'grenadier',
	            label:'Grenadier',
	            type:'infantry',
	            turnSpeed:12,
	            speed:10,
	            cost:160,
	            sight:3,
	            hitPoints:60,
	            primaryWeapon:1,
	            reloadTime:1800,
	            damage:9,
	            moveImageCount:32,
	            imagesToLoad:[{name:'move',count:32}],
	            pixelWidth:16,
	            pixelHeight:16,
	            pixelOffsetX:-8,
	            pixelOffsetY:-8,
	            collisionRadius:3,
	            softCollisionRadius:5
	        },
	        'rocket-soldier':{
	            name:'rocket-soldier',
	            label:'Rocket Soldier',
	            type:'infantry',
	            turnSpeed:12,
	            speed:7,
	            cost:300,
	            sight:5,
	            hitPoints:45,
	            primaryWeapon:1,
	            reloadTime:2600,
	            damage:16,
	            moveImageCount:32,
	            imagesToLoad:[{name:'move',count:32}],
	            pixelWidth:16,
	            pixelHeight:16,
	            pixelOffsetX:-8,
	            pixelOffsetY:-8,
	            collisionRadius:3,
	            softCollisionRadius:5
	        }
	    },
	    preloadImage:preloadImage,
	    loadImageArray:loadImageArray,
	    preloadCount:0,
	    loadedCount:0,
	    loadSpriteSheet:loadSpriteSheet,
	    load:function(name){
	        // Infantry use the same battle pipeline as vehicles (pathfinding,
	        // orders, combat) with their own 32-direction sprite sheets.
	        var details = this.infantryDetails[name];
	        var infantryType = {};
	        infantryType.defaults = {
	            type:'infantry',
	            draw:vehicles.draw,
	            drawSelection: drawSelection,
	            underPoint: underPoint,
	            processOrders:vehicles.processOrders,
	            moveTo:vehicles.moveTo,
	            move:vehicles.move,
	            collision:vehicles.collision,
	            getLife:getLife,
	            animationSpeed:4,
	            health:details.hitPoints,
	            pixelLeft:0,
	            pixelTop:0,
	            pixelOffsetX:0,
	            pixelOffsetY:0,
	            moveDirection:0,
	            turretDirection:0,
	            status:''
	        };
	        this.loadSpriteSheet(infantryType,details,'units/infantry');
	        $.extend(infantryType,details);
	        this.types[name]=infantryType;
	    },
	    add:function(details){
	        var newInfantry = {};
	        var name = details.name;
	        newInfantry.team = game.currentLevel.team;
	        $.extend(newInfantry,this.types[name].defaults);
	        $.extend(newInfantry,this.types[name]);
	        $.extend(newInfantry,details);
	        return newInfantry;
	    }
	};
	
	var vehicles = {
	    types:[],
	    vehicleDetails: {
	        'mcv':{
	            name:'mcv',
	            label:'Mobile Construction Vehicle',
	            type:'vehicle',
    	        turnSpeed:5,
    	        speed:12,
    	        cost:5000,
    	        hitPoints:200,
    	        sight:2,
    	        moveImageCount:32,
    	        pixelWidth:48,
    	        pixelHeight:48, 
    	        pixelOffsetX:-24,
        	    pixelOffsetY:-24,
        	    collisionRadius:12, //20
        	    softCollisionRadius:16,
        	    imagesToLoad:[
    	            {name:'move',count:32}
        	    ],

	        },
	        'harvester':{
	            name:'harvester',
	            label:'Harvester',
	            type:'vehicle',
    	        turnSpeed:5,
    	        speed:12,
    	        cost:1400,
    	        hitPoints:600,
    	        sight:2,
    	        tiberium:0,
    	        moveImageCount:32,
    	        imagesToLoad:[
    	            {name:'move',count:32},
        	        {name:'harvest-00',count:4},
        	        {name:'harvest-04',count:4},
        	        {name:'harvest-08',count:4},
        	        {name:'harvest-12',count:4},
        	        {name:'harvest-16',count:4},
        	        {name:'harvest-20',count:4},
        	        {name:'harvest-24',count:4},
        	        {name:'harvest-28',count:4},
        	    ],
    	        pixelWidth:48,
    	        pixelHeight:48, 
    	        pixelOffsetX:-24,
        	    pixelOffsetY:-24,
        	    collisionRadius:6, //20
        	    softCollisionRadius:12
	        },
	        'light-tank':{
	            name:'light-tank',
	            label:'Light Tank',
	            type:'vehicle',
    	        turnSpeed:5,
    	        speed:18,
    	        cost:600,
    	        sight:3,
    	        hitPoints:300,
    	        primaryWeapon:9,
    	        reloadTime:2000,
    	        moveImageCount:32,
    	        turretImageCount:32,
    	        imagesToLoad:[
    	            {name:'move',count:32},
    	            {name:'turret',count:32}
        	    ],
                
    	        pixelWidth:24,
    	        pixelHeight:24,
    	        pixelOffsetX:-12,
        	    pixelOffsetY:-12,
        	    collisionRadius:5,
        	    softCollisionRadius:9, //10
        	    damage:12
	        },
	        'medium-tank':{
	            name:'medium-tank',
	            label:'Medium Tank',
	            type:'vehicle',
    	        turnSpeed:4,
    	        speed:15,
    	        cost:800,
    	        sight:4,
    	        hitPoints:450,
    	        primaryWeapon:9,
    	        reloadTime:2200,
    	        damage:18,
    	        moveImageCount:32,
    	        turretImageCount:32,
    	        imagesToLoad:[
    	            {name:'move',count:32},
    	            {name:'turret',count:32}
        	    ],
    	        pixelWidth:24,
    	        pixelHeight:24,
    	        pixelOffsetX:-12,
        	    pixelOffsetY:-12,
        	    collisionRadius:5,
        	    softCollisionRadius:9
	        },
	        'mammoth-tank':{
	            name:'mammoth-tank',
	            label:'Mammoth Tank',
	            type:'vehicle',
    	        turnSpeed:3,
    	        speed:9,
    	        cost:1500,
    	        sight:5,
    	        hitPoints:900,
    	        primaryWeapon:9,
    	        reloadTime:2800,
    	        damage:30,
    	        moveImageCount:32,
    	        turretImageCount:32,
    	        imagesToLoad:[
    	            {name:'move',count:32},
    	            {name:'turret',count:32}
        	    ],
    	        pixelWidth:32,
    	        pixelHeight:32,
    	        pixelOffsetX:-16,
        	    pixelOffsetY:-16,
        	    collisionRadius:7,
        	    softCollisionRadius:11
	        },
	        'jeep':{
	            name:'jeep',
	            label:'Hum-Vee',
	            type:'vehicle',
    	        turnSpeed:6,
    	        speed:30,
    	        cost:400,
    	        sight:4,
    	        hitPoints:150,
    	        primaryWeapon:9,
    	        reloadTime:500,
    	        damage:4,
    	        fireSound:'machine_gun',
    	        moveImageCount:32,
    	        turretImageCount:32,
    	        imagesToLoad:[
    	            {name:'move',count:32},
    	            {name:'turret',count:32}
        	    ],
    	        pixelWidth:18,
    	        pixelHeight:18,
    	        pixelOffsetX:-9,
        	    pixelOffsetY:-9,
        	    collisionRadius:4,
        	    softCollisionRadius:7
	        },
        'vtol-gunship':{
            name:'vtol-gunship',
            label:'VTOL Gunship',
            type:'vehicle',
            procedural:true,
            isAircraft:true,
            turnSpeed:8,
            speed:22,
            flySpeed:0.22,
            cost:1200,
            sight:5,
            hitPoints:420,
            reloadTime:400,
            damage:10,
            fireSound:'machine_gun',
            pixelWidth:24,
            pixelHeight:24,
            pixelOffsetX:-12,
            pixelOffsetY:-12,
            pixelLeft:0,
            pixelTop:0,
            collisionRadius:6,
            softCollisionRadius:10,
            imagesToLoad:[],
            move:function(){},
            flyTo:function(dx,dy){
                var d = Math.sqrt(dx*dx+dy*dy) || 1;
                var s = this.flySpeed || 0.22;
                this.x += dx/d*s;
                this.y += dy/d*s;
                var heading = Math.atan2(dx,-dy);
                this.moveDirection = Math.round(heading/(2*Math.PI)*32)%32;
                if (this.moveDirection < 0){ this.moveDirection += 32; }
            },
            processOrders:function(){
                if (!game.step){ return; }
                this.vtT = (this.vtT||0) + 1;
                var o = this.orders;
                if (!o){ o = this.orders = {type:'guard'}; }
                var dx, dy, dist;
                if (o.type == 'move'){
                    dx = o.to.x - this.x; dy = o.to.y - this.y;
                    dist = Math.sqrt(dx*dx+dy*dy);
                    if (dist < 0.9){ this.orders = {type:'guard'}; }
                    else { this.flyTo(dx, dy); }
                } else if (o.type == 'attack'){
                    var t = o.target;
                    if (!t || t.status == 'destroy'){ this.orders = {type:'guard'}; return; }
                    var cx = t.x + (t.gridWidth ? t.gridWidth/2 : 0.5);
                    var cy = t.y + (t.gridHeight ? t.gridHeight : 0.5);
                    dx = cx - this.x; dy = cy - this.y;
                    dist = Math.sqrt(dx*dx+dy*dy);
                    if (dist > 3.2){
                        this.flyTo(dx, dy);
                    } else {
                        var hx = -dy, hy = dx, hl = Math.sqrt(hx*hx+hy*hy) || 1;
                        this.flyTo(hx/hl + dx*0.3, hy/hl + dy*0.3);   // strafe orbit
                        if (this.vtT % 7 == 0 && !this.bulletFiring){
                            var ang = (this.moveDirection||0)/32*2*Math.PI;
                            sounds.play(this.fireSound||'machine_gun');
                            game.explosions.push({x:this.x, y:this.y-0.2, age:0, flash:true});
                            game.fireBullet({x:this.x, y:this.y, angle:ang, range:3.5, source:this, damage:this.damage});
                        }
                    }
                } else {  // guard / idle
                    if (this.vtT % 8 == 0){
                        var fe = findEnemiesInRange(this, 1);
                        if (fe.length){ this.orders = {type:'attack', target:fe[0]}; }
                    }
                }
                if (this.x < 0.5){ this.x = 0.5; } if (this.x > 30.5){ this.x = 30.5; }
                if (this.y < 0.5){ this.y = 0.5; } if (this.y > 26.5){ this.y = 26.5; }
            },
            draw:function(){
                var x = Math.round(this.x*game.gridSize + this.pixelOffsetX + game.viewportAdjustX);
                var y = Math.round(this.y*game.gridSize + this.pixelOffsetY + game.viewportAdjustY);
                if (game.shadowSprite){
                    var sw2 = this.pixelWidth*1.1, sh2 = sw2*(40/64);
                    context.drawImage(game.shadowSprite, x+this.pixelWidth/2 - sw2/2 + 1, y+this.pixelHeight/2 - sh2/2 + 3, sw2, sh2);
                }
                var bob = Math.sin(((game.gfxT||0)*0.35) + this.x) * 1.5;
                var img = game.airImages[(this.factionRow=='nod' || this.team=='nod') ? 'apache' : 'orca'];
                context.save();
                context.translate(x + this.pixelWidth/2, y + this.pixelHeight/2 - 6 + bob);
                context.rotate(((this.moveDirection||0)/32)*2*Math.PI);
                context.drawImage(img, (((this.vtT||0)%16) < 8 ? 0 : 1)*24, 0, 24, 24, -12, -12, 24, 24);
                context.restore();
                if (this.hitPoints && this.health < this.hitPoints){
                    var w = this.pixelWidth, frac = Math.max(0, this.health/this.hitPoints);
                    context.fillStyle = 'rgba(0,0,0,0.55)';
                    context.fillRect(x, y-6, w, 3);
                    context.fillStyle = frac > 0.6 ? '#5ae05a' : (frac > 0.3 ? '#ffd24a' : '#ff5030');
                    context.fillRect(x, y-6, w*frac, 3);
                }
                this.drawSelection();
            }
        },
        'mine':{
            name:'mine',
            label:'Naval Mine',
            type:'vehicle',
            procedural:true,
            isShip:true,
            isMine:true,
            speed:0,
            sight:6,
            hitPoints:150,
            pixelWidth:12,
            pixelHeight:12,
            pixelOffsetX:-6,
            pixelOffsetY:-6,
            pixelLeft:0,
            pixelTop:0,
            collisionRadius:2,
            softCollisionRadius:3,
            imagesToLoad:[],
            move:function(){},
            processOrders:function(){
                if (!game.step){ return; }
                this.mineT = (this.mineT||0) + 1;
                var foes = findEnemiesInRange(this, 0);
                for (var i=0;i<foes.length;i++){
                    var f = foes[i];
                    if (!f || f.status == 'destroy' || !f.isShip){ continue; }
                    var mdx = f.x - this.x, mdy = f.y - this.y;
                    if (mdx*mdx + mdy*mdy < 3.24){   // ~1.8 grid contact
                        this.status = 'destroy';
                        game.explosions.push({x:this.x, y:this.y, age:0, big:true});
                        game.shakeT = 8; game.shakeAmp = 3;
                        (function(self){
                            var blast = function(obj){
                                if (!obj || obj.team == self.team || obj.status == 'destroy'){ return; }
                                var bdx = obj.x - self.x, bdy = obj.y - self.y;
                                var b2 = bdx*bdx + bdy*bdy;
                                if (b2 <= 4){
                                    obj.hitFlash = 3;
                                    obj.health -= 260*(1 - b2/8);
                                    if (obj.health <= 0){
                                        obj.status = 'destroy';
                                        game.explosions.push({x:obj.x, y:obj.y, age:0, big:true});
                                    }
                                }
                            };
                            for (var i=0;i<game.units.length;i++){ blast(game.units[i]); }
                            for (var i=0;i<game.turrets.length;i++){ blast(game.turrets[i]); }
                            for (var i=0;i<game.buildings.length;i++){ blast(game.buildings[i]); }
                        })(this);
                        sounds.play('explosion_huge');
                        return;
                    }
                }
            },
            draw:function(){
                var x = Math.round(this.x*game.gridSize + this.pixelOffsetX + game.viewportAdjustX);
                var y = Math.round(this.y*game.gridSize + this.pixelOffsetY + game.viewportAdjustY);
                if (game.shadowSprite){
                    context.drawImage(game.shadowSprite, x+2, y+3, 8, 5);
                }
                context.fillStyle = '#26282c';
                context.beginPath();
                context.arc(x+6, y+6, 5, 0, 2*Math.PI);
                context.fill();
                context.fillStyle = 'rgba(255,255,255,0.25)';
                context.beginPath();
                context.arc(x+4.5, y+4.5, 1.5, 0, 2*Math.PI);
                context.fill();
                if ((game.gfxT||0) % 40 < 12){
                    context.fillStyle = this.team == 'nod' ? '#ff4030' : '#ffd24a';
                    context.fillRect(x+5, y-2, 2, 2);
                }
                this.drawSelection();
            }
        },
	        'apc':{
	            name:'apc',
	            label:'APC',
	            type:'vehicle',
    	        turnSpeed:5,
    	        speed:22,
    	        cost:700,
    	        sight:4,
    	        hitPoints:500,
    	        primaryWeapon:9,
    	        reloadTime:600,
    	        damage:6,
    	        fireSound:'machine_gun',
    	        moveImageCount:32,
    	        imagesToLoad:[
    	            {name:'move',count:32}
        	    ],
    	        pixelWidth:28,
    	        pixelHeight:28,
    	        pixelOffsetX:-14,
        	    pixelOffsetY:-14,
        	    collisionRadius:6,
        	    softCollisionRadius:10
	        },
	        'flame-tank':{
	            name:'flame-tank',
	            label:'Flame Tank',
	            type:'vehicle',
    	        turnSpeed:5,
    	        speed:20,
    	        cost:800,
    	        sight:2,
    	        hitPoints:300,
    	        primaryWeapon:9,
    	        reloadTime:1600,
    	        damage:26,
    	        nodTint:[1.15,0.45,0.38],
    	        moveImageCount:32,
    	        turretImageCount:32,
    	        imagesToLoad:[
    	            {name:'move',count:32},
    	            {name:'turret',count:32}
        	    ],
    	        pixelWidth:24,
    	        pixelHeight:24,
    	        pixelOffsetX:-12,
        	    pixelOffsetY:-12,
        	    collisionRadius:5,
        	    softCollisionRadius:9
	        },
	        'buggy':{
	            name:'buggy',
	            label:'Nod Buggy',
	            type:'vehicle',
    	        turnSpeed:6,
    	        speed:32,
    	        cost:300,
    	        sight:3,
    	        hitPoints:160,
    	        primaryWeapon:9,
    	        reloadTime:500,
    	        damage:4,
    	        fireSound:'machine_gun',
    	        nodTint:[1.1,0.55,0.5],
    	        moveImageCount:32,
    	        turretImageCount:32,
    	        imagesToLoad:[
    	            {name:'move',count:32},
    	            {name:'turret',count:32}
        	    ],
    	        pixelWidth:16,
    	        pixelHeight:16,
    	        pixelOffsetX:-8,
        	    pixelOffsetY:-8,
        	    collisionRadius:4,
        	    softCollisionRadius:6
	        }
	    },
	    preloadImage:preloadImage,
	    loadImageArray:loadImageArray,
	    preloadCount:0,
	    loadedCount:0,	    
	    collision:function(otherUnit){
	        if(this == otherUnit){
	            return false;
	        }
	        
            //alert(otherUnit.x + ' ' + otherUnit.y)
	        var distanceSquared = Math.pow(this.x -otherUnit.x,2) + Math.pow(this.y -otherUnit.y,2);
	        var radiusSquared = Math.pow((this.collisionRadius + otherUnit.collisionRadius)/game.gridSize ,2);
	        var softHardRadiusSquared = Math.pow((this.softCollisionRadius + otherUnit.collisionRadius)/game.gridSize ,2);
	        var softRadiusSquared = Math.pow((this.softCollisionRadius + otherUnit.softCollisionRadius)/game.gridSize ,2);
	        
	        
	        if (distanceSquared <= radiusSquared) {
	            return {type:'hard',distance:Math.pow(distanceSquared,0.5)};
            } else if (distanceSquared < softHardRadiusSquared) {
                return {type:'soft-hard',distance:Math.pow(distanceSquared,0.5)};
            }else if (distanceSquared <= softRadiusSquared){
                   return {type:'soft',distance:Math.pow(distanceSquared,0.5)}; 
            }else {
                return false;
            }
	    },
	    load:function(name){
	        var details = this.vehicleDetails[name];
	        var vehicleType = {};
	        vehicleType.defaults = {
    	        type:'vehicle',
    	        draw:this.draw,
    	        drawSelection: drawSelection,
    	        underPoint: underPoint,
    	        processOrders:this.processOrders,
    	        moveTo:this.moveTo,
    	        move:this.move,
    	        collision:this.collision,
    	        getLife:getLife,
    	        animationSpeed:4,
    	        health:details.hitPoints,
    	        pixelLeft:0,
    	        pixelTop:0,
    	        pixelOffsetX:0,
    	        pixelOffsetY:0, 
    	        moveDirection:0,
    	        turretDirection:0,
    	        status:''   
    	    };
    	    
    	    this.loadSpriteSheet(vehicleType,details,'units/vehicles');
	        
	        $.extend(vehicleType,details);
	        this.types[name]=(vehicleType);
	    },
	    loadSpriteSheet:loadSpriteSheet,
	    draw:function(){
	        
	        // Finally draw the top part with appropriate animation
	        var imageWidth = this.pixelWidth;
	        var imageHeight = this.pixelHeight;
	        var x = Math.round(this.x*game.gridSize+this.pixelOffsetX+game.viewportAdjustX);
        	var y = Math.round(this.y*game.gridSize+this.pixelOffsetY+game.viewportAdjustY); 
        	var teamYOffset = 0;  
            if (this.team == 'nod' || this.factionRow == 'nod'){ // faction colors are absolute (Nod = row 2)
               teamYOffset = this.pixelHeight;
            }

            

        // track decals behind moving armor (updated once per logic tick)
        if (game.step && this.type=='vehicle' && !this.isShip){
            if (this.lastDX === undefined){ this.lastDX = this.x; this.lastDY = this.y; }
            var mdx = this.x - this.lastDX, mdy = this.y - this.lastDY;
            if (mdx*mdx + mdy*mdy > 0.0008){
                this.trackT = (this.trackT||0) + 1;
                if (this.trackT % 5 == 0 && game.decals.length < 240){
                    game.decals.push({t:'track', x:this.x, y:this.y, a:Math.atan2(mdx,-mdy), age:0});
                }
            }
            this.lastDX = this.x; this.lastDY = this.y;
        }
        // soft drop shadow for depth (Engine v2: precomputed radial-gradient sprite)
        if (!this.isShip){
            if (game.shadowSprite){
                var sw2 = imageWidth*1.25, sh2 = sw2*(40/64);
                context.drawImage(game.shadowSprite,
                    x+imageWidth/2 - sw2/2 + 1,
                    y+imageHeight/2 - sh2/2 + 3,
                    sw2, sh2);
            } else {
                context.fillStyle = 'rgba(0,0,0,0.18)';
                context.beginPath();
                context.arc(x+imageWidth/2+1, y+imageHeight/2+3, imageWidth/3, 0, 2*Math.PI);
                context.fill();
            }
        }
	        if (this.status == "") {
	            var imageList = this.spriteArray["move"];	            
	            var imageIndex = Math.floor(this.moveDirection);
	            context.drawImage(this.spriteCanvas,(imageList.offset+imageIndex)*imageWidth,teamYOffset,imageWidth,imageHeight,x,y,imageWidth,imageHeight);
	        } else {
	            if(!this.animationIndex){
    	            this.animationIndex = 0;
    	        }
    	        var imageList = this.spriteArray[this.status];
	            if (imageList.count>=Math.floor(this.animationIndex/this.animationSpeed)){	                
    	            var imageIndex = Math.floor(this.animationIndex/this.animationSpeed);
    	            context.drawImage(this.spriteCanvas,(imageList.offset+imageIndex)*imageWidth,teamYOffset,imageWidth,imageHeight,x,y,imageWidth,imageHeight); 
	            }
            if (game.step) this.animationIndex++;
            if (this.animationIndex/this.animationSpeed >= imageList.count){
            //alert(this.animationIndex + ' / '+ this.animationSpeed)
            this.animationIndex = 0;
            if(this.status.indexOf('harvest')>-1){
    	                if (!this.tiberium){
    	                    this.tiberium = 0;
    	                }
    	                this.tiberium ++;
    	                if (this.tiberium % 5 == 0){
    	                    this.orders.to.stage --;
    	                }
    	                
    	            }
    	            this.status = "";
    	            
    	        }
	        }
	        
	        if (this.turretDirection >=0 ){
                var turretList = this.spriteArray['turret'];
                if (turretList) {
                     var imageIndex = Math.floor(this.turretDirection);
                     context.drawImage(this.spriteCanvas,(turretList.offset+imageIndex)*imageWidth,teamYOffset,imageWidth,imageHeight,x,y,imageWidth,imageHeight);
                }
            }
	        
	        // veterancy chevrons (earned with kills)
	        if (this.rank){
	            for (var rc = 0; rc < this.rank; rc++){
	                context.fillStyle = rc==0 && this.rank==2 ? '#ffd24a' : '#ffd24a';
	                var cx0 = x + this.pixelWidth - 5;
	                var cy0 = y + 2 + rc*4;
	                context.beginPath();
	                context.moveTo(cx0, cy0+3);
	                context.lineTo(cx0+3, cy0);
	                context.lineTo(cx0+6, cy0+3);
	                context.lineTo(cx0+3, cy0+2);
	                context.fill();
	            }
	        }
	       
            this.drawSelection();
            if (game.debugMode) {

                context.fillStyle = 'white';
                context.fillText(this.orders.type,x,y);
                context.fillText(Math.floor(this.x) +','+Math.floor(this.y),x,y+10);
                this.orders.to && context.fillText(this.orders.to.x +','+this.orders.to.y,x,y+20);
            }
            
              if (game.debugMode) {
                    context.fillStyle = 'rgba(100,200,100,0.4)';
                    context.beginPath();
                    context.arc(this.x*game.gridSize+game.viewportAdjustX,this.y*game.gridSize+game.viewportAdjustY,this.softCollisionRadius,0,Math.PI*2);
                    context.fill();


                    context.fillStyle = 'rgba(200,0,0,0.4)';
                    context.beginPath();
                    context.arc(this.x*game.gridSize+game.viewportAdjustX,this.y*game.gridSize+game.viewportAdjustY,this.collisionRadius,0,Math.PI*2);
                    context.fill();

                    
                }

	    },
	    movementSpeed:0,
	    moveTo:function(destination,turretAtTarget){
	        var start = [Math.floor(this.x),Math.floor(this.y)];
            var end = [destination.x,destination.y];
            this.path = findPath(start,end,this.team == game.currentLevel.team);
            //this.path = [];
            //this.path = [{x:start[0],y:start[1]},{x:end[0],y:end[1]}];
            this.instructions = [];
            if (this.path.length<=1){
                if (Math.abs(this.x-destination.x)<1 && Math.abs(this.y-destination.y)<1){
                    if (this.x==end.x && this.y == end.y){
                        //reached
                    } else {
                        this.path = [{x:start[0],y:start[1]},{x:end[0],y:end[1]}];
                    }
                }
            }
            if (this.path.length>1){       
                  var newAngle=findAngle(this.path[1],this.path[0],32);  
                  var movement = this.movementSpeed*game.speedAdjustmentFactor/game.gridSize;

                  var angleRadians = (this.moveDirection/32)*2*Math.PI;               
                  this.x = (this.x - movement*Math.sin(angleRadians));
                  this.y = (this.y - movement*Math.cos(angleRadians));
                  this.colliding = false;
                  
                  var collision;          
                  for (var k = game.units.length - 1; k >= 0; k--){
                       
                        if (collision = this.collision(game.units[k])){        
                            if (collision.distance<this.collisionDistance){
                                this.collisionType = collision.type;
                                this.collisionDistance = collision.distance;
                                this.collisionWith = game.units[k];    
                                this.colliding = true;
                                //alert('colliding' + this.collisionType)
                            }
                        }
                    };
                
                    for (var k =0; k< game.obstructionGrid.length;k++){
                        for(var l=0;l<game.obstructionGrid[k].length;l++){
                            if (game.obstructionGrid[k][l]>0){
                                //alert((k+0.5)*game.gridSize +' '+(l+0.5)*game.gridSize + ' game.gridSize*0.5')
                                var tile = {x:(l+0.5),y:(k+0.5),
                                        collisionRadius:game.gridSize*0.5,softCollisionRadius:game.gridSize*0.7};
                                if(collision = this.collision(tile)){
                                   if (collision.distance<this.collisionDistance){
                                        this.collisionType = collision.type;
                                        this.collisionDistance = collision.distance;
                                        this.collisionWith = tile;    
                                        this.colliding = true;
                                        //alert('colliding' + this.collisionType)
                                    }    
                                }
                            }
                        }
                    }
 
                    this.x = (this.x + movement*Math.sin(angleRadians));
                    this.y = (this.y + movement*Math.cos(angleRadians));
                    
                
                //this.movementSpeed = this.speed;
                if (this.colliding){
                    //his.movementSpeed = 0;
                    var collDirection=findAngle(this.collisionWith,this,32);
                    var dTurn = angleDiff(this.moveDirection,collDirection,32);
                    var dTurnDestination = angleDiff(newAngle,collDirection,32);
                   
                    /*if(this.collisionWith && this.collisionWith.type=='vehicle' && this.collisionType.indexOf('hard')>-1 && Math.abs(dTurn)<9){
                          if(this.collisionWith.instructions.length==0 && this.collisionWith.orders.type == 'guard'){
                              this.collisionWith.orders = {type:'make-way',for:this};

                          }
                     }*/

                    switch (this.collisionType){

                        case 'hard':
 
                            //alert('collDirection'+collDirection + 'moveDirection '+this.moveDirection + ' dTurn ' +dTurn);
               	            /**/
                            this.movementSpeed = 0;
                            if (Math.abs(dTurn) == 0){ // Bumping into something ahead
                                if(Math.abs(dTurnDestination)>0){
                                    newAngle = addAngle(this.moveDirection,-1*dTurnDestination/Math.abs(dTurnDestination),32);
                                } else {
                                    newAngle = addAngle(this.moveDirection,-1,32);
                                }
                                
                                
                                ////console.log('moving:' + this.moveDirection +' coll: '+this.collisionType+' '+collDirection + ' dTurn:' +dTurn + ' RESULT: newAngle:' +newAngle +' speed:'+this.movementSpeed);
                                this.moveDirection = newAngle;
                                
                            } else if (Math.abs(dTurn) <= 2){ // Bumping into something ahead
    
                                //if (Math.abs(dTurn)<Math.abs(dTurnDestination)){
                                    newAngle = addAngle(this.moveDirection,-1*dTurn/Math.abs(dTurn),32);
                                    ////console.log('moving:' + this.moveDirection +' coll: '+this.collisionType+' '+collDirection + ' dTurn:' +dTurn + ' RESULT: newAngle:' +newAngle +' speed:'+this.movementSpeed);
                                    this.moveDirection = newAngle;
                                //}
                                
                                //newAngle = this.moveDirection;
                                //addAngle(this.moveDirection,-dTurn*1,32);
                                
                            } else if (Math.abs(dTurn) < 4){

                                    //this.movementSpeed -= this.speed/2;
                                //if (this.movementSpeed < -this.speed){
                                  //      this.movementSpeed = -this.speed;
                                //}
                                //if (Math.abs(dTurn)<Math.abs(dTurnDestination)){
                                newAngle = addAngle(this.moveDirection,-1*dTurn/Math.abs(dTurn),32);
                                //console.log('moving:' + this.moveDirection +' coll: '+this.collisionType+' '+collDirection + ' dTurn:' +dTurn + ' RESULT: newAngle:' +newAngle +' speed:'+this.movementSpeed);
                                //}
                                this.moveDirection = newAngle;
 
                            } else if (Math.abs(dTurn) < 9) {
                                    newAngle = addAngle(this.moveDirection,-dTurn/Math.abs(dTurn),32);
                                    this.moveDirection = newAngle;
                            } else {
                                this.movementSpeed = this.speed;
                            }
                            
                            break;
                        case 'soft-hard':  
                            /*if(this.collisionWith && this.collisionWith.type=='vehicle' && Math.abs(dTurn)<2 ){
                                 if(this.collisionWith.instructions.length==0 && this.collisionWith.orders.type == 'guard'){
                                     this.collisionWith.orders = {type:'make-way',for:this};

                                 }
                            }*/
                            if (Math.abs(dTurn) == 0){ // Bumping into something ahead
                                this.movementSpeed = 0;
                                
                                if(Math.abs(dTurnDestination)>0){
                                    newAngle = addAngle(this.moveDirection,-1*dTurnDestination/Math.abs(dTurnDestination),32);
                                } else {
                                    newAngle = addAngle(this.moveDirection,-1,32);
                                }
                                //console.log('moving:' + this.moveDirection +' coll: '+this.collisionType+' '+collDirection + ' dTurn:' +dTurn + ' RESULT: newAngle:' +newAngle +' speed:'+this.movementSpeed);
                                
                                this.moveDirection = newAngle;
                            } else if (Math.abs(dTurn) <= 2){ // Bumping into something ahead
                                this.movementSpeed = 0;
                                /*this.movementSpeed = this.speed*(this.collisionDistance-this.collisionRadius)/(this.softCollisionRadius - this.collisionRadius);
                                if (this.movementSpeed<0) {
                                    this.movementSpeed = 0;
                                }*/
                                //this.movementSpeed  =this.speed/3;//-= this.speed*1/3;
                                newAngle = addAngle(this.moveDirection,-1*dTurn/Math.abs(dTurn),32);
                                //console.log('moving:' + this.moveDirection +' coll: '+this.collisionType+' '+collDirection + ' dTurn:' +dTurn + ' RESULT: newAngle:' +newAngle +' speed:'+this.movementSpeed);
                                this.moveDirection = newAngle;
                            } else if (Math.abs(dTurn) < 4){
                                this.movementSpeed = 0;                                
                                //if (Math.abs(dTurn)<Math.abs(dTurnDestination)){
                                newAngle = addAngle(this.moveDirection,-1*dTurn/Math.abs(dTurn),32);
                                //}
                                //console.log('moving:' + this.moveDirection +' coll: '+this.collisionType+' '+collDirection + ' dTurn:' +dTurn + ' RESULT: newAngle:' +newAngle +' speed:'+this.movementSpeed);
                                
                                this.moveDirection = newAngle;
                            } else if (Math.abs(dTurn) < 9) {
                                //this.movementSpeed = this.speed*(this.collisionDistance-this.collisionRadius)/(this.softCollisionRadius - this.collisionRadius);
                                //if (this.movementSpeed<0) {
                                this.movementSpeed = 0;
                                //}
                                //this.movementSpeed =this.speed/2;//-= this.speed/3;
                                newAngle = addAngle(this.moveDirection,-1*dTurn/Math.abs(dTurn),32);
                                //console.log('moving:' + this.moveDirection +' coll: '+this.collisionType+' '+collDirection + ' dTurn:' +dTurn + ' RESULT: newAngle:' +newAngle +' speed:'+this.movementSpeed);
                                
                                this.moveDirection = newAngle;
                            } else {
                                this.movementSpeed = this.speed;
                                //console.log('moving:' + this.moveDirection +' coll: '+this.collisionType+' '+collDirection + ' dTurn:' +dTurn + ' RESULT: newAngle:' +newAngle +' speed:'+this.movementSpeed);
                                
                                //newAngle = this.moveDirection;
                            }
                            break;                    
                            
                        case 'soft':
                            if (Math.abs(dTurn) == 0){ // Bumping into something ahead
                                this.movementSpeed = this.speed*(this.collisionDistance-this.collisionRadius)/(this.softCollisionRadius - this.collisionRadius);
                                if (this.movementSpeed<0) {
                                    this.movementSpeed = 0;
                                }
                                if(Math.abs(dTurnDestination)>0){
                                    newAngle = addAngle(this.moveDirection,-1*dTurnDestination/Math.abs(dTurnDestination),32);
                                } else {
                                    newAngle = addAngle(this.moveDirection,-1,32);
                                }
                                //console.log('moving:' + this.moveDirection +' coll: '+this.collisionType+' '+collDirection + ' dTurn:' +dTurn + ' RESULT: newAngle:' +newAngle +' speed:'+this.movementSpeed);
                                //this.moveDirection = newAngle;
                                //this.moveDirection = newAngle;
                            } else if (Math.abs(dTurn) <= 2){ // Bumping into something ahead
                                this.movementSpeed = this.speed*(this.collisionDistance-this.collisionRadius)/(this.softCollisionRadius - this.collisionRadius);
                                if (this.movementSpeed<0) {
                                    this.movementSpeed = 0;
                                }
                                
                                newAngle = addAngle(this.moveDirection,-dTurn*1,32);
                                //console.log('moving:' + this.moveDirection +' coll: '+this.collisionType+' '+collDirection + ' dTurn:' +dTurn + ' RESULT: newAngle:' +newAngle +' speed:'+this.movementSpeed);
                                //this.moveDirection = newAngle;
                            } else if (Math.abs(dTurn) < 4){
                                this.movementSpeed = this.speed*(this.collisionDistance-this.collisionRadius)/(this.softCollisionRadius - this.collisionRadius);
                                if (this.movementSpeed<0) {
                                    this.movementSpeed = 0;
                                }
                                
                                newAngle = addAngle(this.moveDirection,-dTurn*1,32);
                                //console.log('moving:' + this.moveDirection +' coll: '+this.collisionType+' '+collDirection + ' dTurn:' +dTurn + ' RESULT: newAngle:' +newAngle +' speed:'+this.movementSpeed);
                                //this.moveDirection = newAngle;
                            } else if (Math.abs(dTurn) < 9) {
                               this.movementSpeed = this.speed;
                                
                                newAngle = addAngle(this.moveDirection,-dTurn*1,32);
                                //console.log('moving:' + this.moveDirection +' coll: '+this.collisionType+' '+collDirection + ' dTurn:' +dTurn + ' RESULT: newAngle:' +newAngle +' speed:'+this.movementSpeed);
                                //this.moveDirection = newAngle;
                            } else {
                                this.movementSpeed = this.speed;
                                //console.log('moving:' + this.moveDirection +' coll: '+this.collisionType+' '+collDirection + ' dTurn:' +dTurn + ' RESULT: newAngle:' +newAngle +' speed:'+this.movementSpeed);
                                //newAngle = this.moveDirection;
                            }
                            break;
                    }
                } else {
                    this.movementSpeed = this.speed;
                }
                
                if (this.movementSpeed > this.speed){
                    this.movementSpeed = this.speed;
                } else if(this.movementSpeed < -this.speed){
                    this.movementSpeed = -this.speed;
                }
                if (this.moveDirection != newAngle){
                    this.instructions.push({type:'turn',toDirection:newAngle});
                }  
                var magTurn = Math.abs(angleDiff(this.moveDirection,newAngle,32));
                //if (magTurn<2 || this.colliding){
                    
                var collision2;          
                for (var k =0; k< game.obstructionGrid.length;k++){
                    for(var l=0;l<game.obstructionGrid[k].length;l++){
                        if (game.obstructionGrid[k][l]>0){
                            //alert((k+0.5)*game.gridSize +' '+(l+0.5)*game.gridSize + ' game.gridSize*0.5')
                            var tile = {x:(l+0.5),y:(k+0.5),
                                    collisionRadius:game.gridSize*0.5,softCollisionRadius:game.gridSize*0.7};
                            if(collision2 = this.collision(tile)){
                                break;
                            }
                        }
                    }
                };
            
                if (magTurn<3 || this.colliding){
                    this.instructions.push({type:'move',distance:1}); 
                }
                
                var turretAngle;
                if (turretAtTarget){
                    turretAngle = findAngle(destination,this,32);
                } else {
                    //turretAngle = this.moveDirection;
                    //if (this.path.length>0)
                    turretAngle =  findAngle(this.path[1],this.path[0],32); 
                    // turretAngle = findAngle({x:targetX,y:targetY},this,32);
                    //this.turretDirection = newAngle;
                }
                if (this.turretDirection != turretAngle ){
                    this.instructions.push({type:'aim',toDirection:turretAngle});
                }
                 
        
            }
	    },
        
	    processOrders:function(){
	        this.colliding = false;
            this.collisionType = '';
            this.collisionDistance = this.softCollisionRadius+1;
            this.collisionWith = null;
            this.movementSpeed = 0;
            this.instructions = [];
            
	        if(!this.orders){
	            this.orders = {type:'guard'};
	        }
	        
	        if (this.orders.type == 'harvest'){
	            
	            
                
	            if (!this.orders.to){
	                this.orders.to = findTiberiumInRange(this);      
	            }
	            if (!this.orders.to){
	                if (this.tiberium){
	                    this.orders = {type:'harvest-return'};
	                }
	                return;
	            }
	            var distance = Math.pow(Math.pow(this.orders.to.y+0.5-this.y,2)+Math.pow(this.orders.to.x+0.5-this.x,2),0.5);
	            
                if (distance >1.5*this.softCollisionRadius/game.gridSize){              
                    this.moveTo(this.orders.to);
                } else {
                    if (this.tiberium && this.tiberium >= 14) {
                        this.orders = {type:'harvest-return',to:this.orders.from,from:this.orders.to};
                        return;      
                    }
                    
                    if (this.orders.to.stage< 1){
                        this.orders.to = findTiberiumInRange(this);
                    } else {
                        if (!this.tiberium|| this.tiberium<14){
                            if (this.status==""){
                                this.status = "harvest-"+((Math.floor(this.moveDirection/4)*4)<10?'0':'')+(Math.floor(this.moveDirection/4)*4);
                            }
                        } 
                        
                    }              
                }
	            
	        } else if (this.orders.type == 'harvest-return'){
	               
    	            if (!this.orders.to){
    	                this.orders.to = findRefineryInRange(this);         
    	                if (!this.orders.to){
        	                return;
        	            }
    	            }
    	            
    	            var destination = {x:this.orders.to.x,y:this.orders.to.y+2};  	             
    	            var distance = Math.pow(Math.pow(destination.y-this.y,2)+Math.pow(destination.x-this.x,2),0.5);
                    //alert(distance)
                    if (distance >  3*this.softCollisionRadius/game.gridSize){              
                        this.moveTo(destination);
                        //this.moveTo({x:10,y:10})
                    } else if (this.orders.to.life != "ultra-damaged"){
                        if (this.tiberium ==0){
                            this.orders = {type:'harvest',to:this.orders.from,from:this.orders.to};
                            return;
                        }
                        
                        if (this.moveDirection != 14){
        	                this.instructions.push({type:'turn',toDirection:14});
        	                return;
        	            } 
        	            
        	            if (this.orders.to.status == ""){
        	                this.status = 'destroy';   
        	                //alert(this.orders.to.name)
        	                //alert (this.name)
        	                //alert(this.orders.from)
        	                this.orders.to.harvester = this;      	                
            	            this.orders.to.status = 'unload';
            	            this.orders.to.animationIndex = 0;
            	            
        	            }        
                    }
                    return;
    	        } else if (this.orders.type == 'make-way'){
	            //alert('Make way for '+this.orders.for)
	            
	            //this.orders = {type:'move',to:{x:Math.round(this.orders.for.x+2),y:Math.round(this.orders.for.y+1)}};
	            
	            //var collDirection=findAngle(this.orders.for,this,32);
                //var dTurn = angleDiff(this.moveDirection,collDirection,32);
                
                if (Math.abs(collDirection) > 16){
                    this.instructions.push({type:'move',distance:0.25});
                } else {
                    this.instructions.push({type:'move',distance:-0.25});
                }
	            
	            this.movementSpeed = this.speed;
	            this.orders={type:'guard'};
	        } 
	        else if (this.orders.type == 'move'){
                //alert(this.processOrders)
                
                this.moveTo(this.orders.to);
                //alert(this.collisionRadius/game.gridSize)
                
                var distance = Math.pow(Math.pow(this.orders.to.y+0.5-this.y,2)+Math.pow(this.orders.to.x+0.5-this.x,2),0.5);
                //console.log(distance + ' '+1.5*2*this.softCollisionRadius/game.gridSize)
                var reachedThreshold = this.softCollisionRadius/game.gridSize <0.5?0.5+this.softCollisionRadius/game.gridSize:this.softCollisionRadius/game.gridSize;
                if ((distance <=reachedThreshold) 
                    //(this.path.length <= 1) 
                    ||(this.colliding && this.collisionType=='soft' && distance<= reachedThreshold +this.collisionRadius/game.gridSize)
                    || (this.colliding && this.collisionType=='soft-hard' && distance<= reachedThreshold+2*this.collisionRadius/game.gridSize)
                    || (this.colliding && this.collisionType=='hard' && distance<= reachedThreshold+3*this.collisionRadius/game.gridSize)){                    
                    this.orders={type:'guard'};
                    //alert(this.collisionType + ' '+distance)
                    /*if (this.name == 'harvester'){
                        if (this.tiberium && this.tiberium >= 10) {
                            this.orders = {type:'harvest-return'};
                        } else {
                            this.orders = {type:'harvest'};  
                        }
                        
                    }*/
                }
                
                
	        } 
	        else if (this.orders.type == 'patrol'){
	            // if i see enemy while patrolling, go jump to the first enemy :)
	            var enemiesInRange = findEnemiesInRange(this,2);
	            if (enemiesInRange.length > 0){
	                var enemy = enemiesInRange[0];
	                this.orders = {type:'attack',target:enemy,lastOrders:this.orders};
	                return;
	            }
                
                this.moveTo(this.orders.to);
                var distance = Math.pow(Math.pow(this.orders.to.y-this.y,2)+Math.pow(this.orders.to.x-this.x,2),0.5);
                if(distance< 4*this.softCollisionRadius/game.gridSize){
                    this.orders={type:'patrol',to:this.orders.from,from:this.orders.to};
                }
	        } 
	        else if (this.orders.type == 'protect' || this.orders.type == 'attack'){
                
                if (this.orders.target.status=='destroy'){
                    var enemiesInRange = findEnemiesInRange(this,2);
    	            if (enemiesInRange.length > 0){
    	                var enemy = enemiesInRange[0];
    	                this.orders = {type:'attack',target:enemy,lastOrders:this.orders};
    	                return;
    	            } else {
    	                if (this.orders.lastOrders){
    	                    this.orders = this.orders.lastOrders
    	                } else {
    	                    this.orders = {type:'guard'}; 
    	                }
    	                
                        return;
    	            }
                    
                }
                
                if(this.orders.type=='protect'){
                    var enemiesInRange = findEnemiesInRange(this,2);
    	            if (enemiesInRange.length > 0){
    	                var enemy = enemiesInRange[0];
    	                this.orders = {type:'attack',target:enemy,lastOrders:this.orders};
    	                return;
    	            }
                }
                //var start = [Math.floor(this.x),Math.floor(this.y)];
                //adjust to center of target for buildings
                
                
                
                var targetX = this.orders.target.x;
                var targetY = this.orders.target.y;
                var targetCGX = this.orders.target.x;
                var targetCGY = this.orders.target.y;
                
                if (this.orders.target.type=='turret'){
                    targetX += this.orders.target.pixelWidth/(2*game.gridSize);
                    targetY += this.orders.target.pixelHeight/(2*game.gridSize);
                    targetCGX = targetX;
                    targetCGY = targetY;
                    
                } 
                
                if (this.orders.target.type == 'building'){
                    targetX += this.orders.target.gridWidth/2
                    targetY += this.orders.target.gridHeight;   
                    targetCGX = targetX;
                    targetCGY += this.orders.target.gridHeight/2;
                    
                }
                
                
           

                
                if(Math.pow(targetX-this.x,2)+Math.pow(targetY-this.y,2) > Math.pow(this.sight-1,2)){
                    this.moveTo({x:Math.floor(targetX),y:Math.floor(targetY)},true);
                }
                
                if(Math.pow(targetX-this.x,2)+Math.pow(targetY-this.y,2)<= Math.pow(this.sight,2)){ 
                    if(this.orders.type == 'attack'){
                        var turretAngle = findAngle({x:targetCGX,y:targetCGY},this,32);
                        if (this.turretDirection == turretAngle){
                            // aiming turret at him and within range... FIRE!!!!!
                            this.instructions.push({type:'fire'});
                            //this.instructions=[{type:'fire'}];
                        } else {
                            this.instructions.push({type:'aim',toDirection:turretAngle});
                            //console.log('turret '+this.turretDirection +'  -> '+turretAngle)
                        }
                    }
                    // do nothing... wait...
                }
	        } 
	        else if (this.orders.type == 'build'){
	            if (this.moveDirection != 15){
	                this.instructions.push({type:'turn',toDirection:15});
	            } else {
	                this.status = 'destroy';
	                sounds.play('construction');
	                game.buildings.push(buildings.add({name:'construction-yard',x:Math.floor(this.x)-1,y:Math.floor(this.y)-1,status:'build'}));
	            }
	        }
	        else if (this.orders.type == 'guard'){
	            // first see if an evil unit is in sight and track it :)
	            var enemiesInRange = findEnemiesInRange(this,2);
	            if (this.primaryWeapon && enemiesInRange.length > 0){
	                var enemy = enemiesInRange[0];
	                this.orders = {type:'attack',target:enemy};
	            }
	        }
	    },
	    move: function(){
	        this.moving = false;
	        this.attacking = false;
	        if(!this.instructions){
	            this.instructions = [];
	        }
	        if(this.instructions.length == 0){
	            
	            return;
	        }
	        
	        for (var i = 0; i< this.instructions.length; i++){
	           var instr = this.instructions[i];
   	           if (instr.type == 'turn'){
   	                if(instr.toDirection == this.moveDirection){
       	                // instruction complete...
       	               instr.type = 'done';
       	                //return;
       	            }
       	            if ((instr.toDirection > this.moveDirection && (instr.toDirection - this.moveDirection) < 16)
       	                || (instr.toDirection < this.moveDirection && (this.moveDirection- instr.toDirection ) > 16)){
                           //alert(this.turnSpeed*0.05)
       	                this.moveDirection = this.moveDirection + this.turnSpeed*0.1;
       	                if((this.moveDirection-instr.toDirection)*(this.moveDirection + this.turnSpeed*0.1-instr.toDirection) <=0){
       	                    this.moveDirection = instr.toDirection;
       	                }
       	            } else {
       	                this.moveDirection = this.moveDirection - this.turnSpeed*0.1;
       	                if((this.moveDirection-instr.toDirection)*(this.moveDirection - this.turnSpeed*0.1-instr.toDirection) <=0){
       	                    this.moveDirection = instr.toDirection;
       	                }
       	            }
       	            if (this.moveDirection>31){
       	                this.moveDirection = 0;
       	            } else if(this.moveDirection<0){
       	                this.moveDirection = 31;
       	            }        
       	        }
       	          
      	        if (instr.type == 'move'){
      	            //alert(1);
      	            
       	            if(instr.distance<=0){
       	                //this.instructions.splice(0,1);
       	                //return;
       	                instr.type = 'done';
       	                return;
       	            }
       	            this.moving = true;
       	            //alert(this.movementSpeed)
       	            var movement = this.movementSpeed*game.speedAdjustmentFactor/game.gridSize;
       	            instr.distance -= movement;
       	            var angle = (this.moveDirection/32)*2*Math.PI; 
       	           
       	            this.x = (this.x - movement*Math.sin(angle));
                    this.y = (this.y - movement*Math.cos(angle));
                    
       	        }
                if (instr.type == 'aim'){
	            
    	            //alert('aiming: ' + instr.toDirection + ' and turret is at '+this.turretDirection)
                    if(instr.toDirection == this.turretDirection){
    	                // instruction complete...
    	               instr.type = 'done';
    	                //return;
    	            } else {
    	                
    	                var delta = angleDiff(Math.floor(this.turretDirection),Math.floor(instr.toDirection),32);
    	                if(Math.abs(delta) < 1){
    	                    //this.turretDirection = instr.toDirection
    	                    this.turretDirection = instr.toDirection;
    	                    instr.type = 'done';
    	                } else {
    	                    this.turretDirection = addAngle(this.turretDirection,delta/Math.abs(delta),32)
    	                }
    	            }
    	        }
    	        
                if (instr.type == 'fire'){
                   // alert(this.fireCounter)
                    if (!this.bulletFiring){
                        sounds.play(this.fireSound||'tank_fire');
                        this.bulletFiring = true;
                        var angle = (this.turretDirection/32)*2*Math.PI;                      
                        game.explosions.push({x:this.x-0.55*Math.sin(angle),y:this.y-0.55*Math.cos(angle),age:0,flash:true});
                        game.fireBullet({x:this.x,y:this.y,angle:angle,range:this.sight,source:this,damage:this.damage});
                    }

                    
       	        }
   	        };
	    },
        add:function(details){
	        var newVehicle = {};
	        var name = details.name;
	        newVehicle.team = game.currentLevel.team;
	        $.extend(newVehicle,this.types[name].defaults);

	        $.extend(newVehicle,this.types[name]);
	        $.extend(newVehicle,details);
	        
	        return newVehicle;
	    }
	};

    var turrets = {
         types:[],
         turretDetails: {
 	        'gun-turret':{
 	            name:'gun-turret',
 	            label:'Gun Turret',
 	            type:'turret',
 	            powerIn:20,
     	        primaryWeapon:12,
     	        cost:600,
     	        hitPoints:200,
     	        sight:5,
     	        turnSpeed:5,
     	        reloadTime:1500,
     	        damage:14,
     	        pixelWidth:24,
     	        pixelHeight:24,
     	        imagesToLoad:[
        	        {name:'build',count:20},
        	        {name:'damaged',count:32},
        	        {name:"healthy",count:32}                  
        	    ], 
     	        pixelOffsetX:-12,
         	    pixelOffsetY:-12,
	            pixelTop:12,
	            pixelLeft:12,
	            gridWidth:1,
        	    gridHeight:1,
	            gridShape:[[1]]
 	        },
 	        'guard-tower':{
 	            name:'guard-tower',
 	            label:'Guard Tower',
 	            type:'turret',
 	            powerIn:10,
     	        primaryWeapon:1,
     	        cost:500,
     	        hitPoints:300,
     	        sight:4,
     	        turnSpeed:12,
     	        reloadTime:700,
     	        damage:6,
     	        fireSound:'machine_gun',
     	        pixelWidth:24,
     	        pixelHeight:24, 
     	        pixelOffsetX:-12,
         	    pixelOffsetY:-12,
	            pixelTop:12,
	            pixelLeft:12,
	            imagesToLoad:[
        	        {name:'build',count:21},
        	        {name:"healthy",count:1},
        	        {name:'damaged',count:1}                  
        	    ],
        	    gridWidth:1,
        	    gridHeight:1,
	            gridShape:[[1]]
 	        },
 	        'obelisk':{
 	            name:'obelisk',
 	            label:'Obelisk of Light',
 	            type:'turret',
 	            powerIn:40,
     	        primaryWeapon:1,
     	        weaponType:'laser',
     	        cost:1500,
     	        hitPoints:400,
     	        sight:6,
     	        turnSpeed:32,
     	        reloadTime:3000,
     	        damage:60,
     	        pixelWidth:24,
     	        pixelHeight:24, 
     	        pixelOffsetX:-12,
         	    pixelOffsetY:-12,
	            pixelTop:12,
	            pixelLeft:12,
	            imagesToLoad:[
        	        {name:'build',count:4},
        	        {name:"healthy",count:1},
        	        {name:'damaged',count:1}                  
        	    ],
        	    gridWidth:1,
        	    gridHeight:1,
	            gridShape:[[1]]
 	        },
 	        
 	    },
 	    preloadImage:preloadImage,
 	    loadImageArray:loadImageArray,
 	    preloadCount:0,
 	    loadedCount:0,
 	    load:function(name){
 	        var details = this.turretDetails[name];
 	        var turretType = {};
 	        turretType.defaults = {
     	        type:'turret',
     	        status:'',
     	        
     	        draw:this.draw,
     	        drawSelection: drawSelection,
     	        processOrders: this.processOrders,
     	        underPoint: underPoint,
     	        move:this.move,
     	        getLife:getLife,
     	        animationSpeed:4,
     	        health:details.hitPoints,
     	        pixelLeft:0,
     	        pixelTop:0,
     	        pixelOffsetX:0,
     	        pixelOffsetY:0,   
     	        turretDirection:0    
     	    };


            this.loadSpriteSheet(turretType,details,'turrets')

 	        $.extend(turretType,details);
 	        this.types[name]=(turretType);
 	    },
 	    loadSpriteSheet:loadSpriteSheet,
 	    draw:function(){
	        var life = this.getLife();
            var teamYOffset = 0;  
            if (this.team == 'nod' || this.factionRow == 'nod'){ // faction colors are absolute (Nod = row 2)
               teamYOffset = this.pixelHeight;
               //alert(teamYOffset)
            }
            
	        if (this.status=="build" || this.status=="sell"){
	            imageCategory = 'build';
	        } else if (this.status ==""){
	            imageCategory = this.life;
	            if (this.life == 'ultra-damaged'){ // turrets don't have ultra damaged. :)
    	            imageCategory ='damaged';
    	        }
	        }

	        
	        var imageList = this.spriteArray[imageCategory];
	        var imageWidth = this.gridShape[0].length*game.gridSize;
	        var imageHeight = this.sheetHeight || this.spriteImage.height/2;
	        
	        

	        var x = this.x*game.gridSize+game.viewportAdjustX;
	        var y = this.y*game.gridSize+game.viewportAdjustY;
	        if (this.status == "") {   
	            // static towers (single frame) don't rotate; gun turrets have 32 frames
	            var imageIndex = imageList.count>1 ? Math.floor(this.turretDirection)%imageList.count : 0;
	            
	            context.drawImage(this.spriteCanvas,(imageList.offset+imageIndex)*imageWidth,teamYOffset,imageWidth,imageHeight,x,y,imageWidth,imageHeight);
	        } else {
	            if(!this.animationIndex){
    	            this.animationIndex = 0;
    	        }
	            if (imageList.count>=Math.floor(this.animationIndex/this.animationSpeed)){	                
    	            var imageIndex = Math.floor(this.animationIndex/this.animationSpeed);
    	            if (this.status =='sell'){
    	                imageIndex = imageList.count-1 - Math.floor(this.animationIndex/this.animationSpeed);
    	            }
    	            context.drawImage(this.spriteCanvas,(imageList.offset+imageIndex)*imageWidth,teamYOffset,imageWidth,imageHeight,x,y,imageWidth,imageHeight);
	            }
            if (game.step) this.animationIndex++;
            if (this.animationIndex/this.animationSpeed >= imageList.count){
            //alert(this.animationIndex + ' / '+ this.animationSpeed)
            this.animationIndex = 0;
            this.status = "";  
	                if (this.status == 'sell'){
    	                this.status = 'destroy';    
    	            }
    	        }
	        }
	        
	        if (this.turretDirection >=0 ){
                var turretList = this.spriteArray['turret'];
                if (turretList) {
                     var imageIndex = Math.floor(this.turretDirection);
                     context.drawImage(this.spriteCanvas,(turretList.offset+imageIndex)*imageWidth,teamYOffset,imageWidth,imageHeight,x,y,imageWidth,imageHeight);
                }
            }
	        this.drawSelection();

 	    },
 	    processOrders:function(){
	        
	        if(!this.orders){
	            this.orders = {type:'guard'};
	        }
	        //this.orders = {type:'move',to:{x:11,y:12}}; //{type:patrol,from:{x:9,y:5},to:{x:11,y:5}} // {type:guard} // {type:move,to:{x:11,y:5}} // {type:attack} // {type:protect}


	        if (this.orders.type == 'attack'){
                this.instructions=[]; 
                if (this.orders.target.status=='destroy'){
                    this.orders = {type:'guard'};
                    return;
                }
                
                var start = [Math.floor(this.x),Math.floor(this.y)];
                //adjust to center of target for buildings
                var targetX = this.orders.target.x;
                var targetY = this.orders.target.y;
                if (this.orders.target.type=='turret'){
                    targetX += this.orders.target.pixelWidth/(2*game.gridSize);
                    targetY += this.orders.target.pixelHeight/(2*game.gridSize);
                } 
                
                if (this.orders.target.type == 'building'){
                    targetX += this.orders.target.gridWidth/2
                    targetY += this.orders.target.gridHeight/2;   
                }
                                   
                if(Math.pow(targetX-this.x,2)+Math.pow(targetY-this.y,2)>= Math.pow(this.sight,2)){ 
                    //alert('not attacking '+this.orders.target.name)
                    this.orders = {type:'guard'};// out of range go back to guard mode.
                    
                } else {
                    if(this.orders.type == 'attack'){
                        var turretAngle = findAngle({x:targetX,y:targetY},this,32);
                        if (this.turretDirection != turretAngle){
                            this.instructions.push({type:'aim',toDirection:turretAngle});
                           //alert('pusing direction ' + turretAngle)
                        } else {
                            // aiming turret at him and within range... FIRE!!!!!
                            //alert(turretAngle)
                            this.fireTarget = this.orders.target;
                            this.instructions.push({type:'fire'});
                            // this only processes if the guy has some ammo
                        }
                        
                    }
                    // do nothing... wait...
                }
	        } 
	        else if (this.orders.type == 'guard'){
	            // first see if an evil unit is in sight and track it :)
	            var enemiesInRange = findEnemiesInRange(this,0);
	            if (enemiesInRange.length > 0){
	                var enemy = enemiesInRange[0];
	                
	                this.orders = {type:'attack',target:enemy};
	                
	            }
	        }
	    },
	    move: function(){
	        if(!this.instructions){
	            this.instructions = [];
	        }
	        if(this.instructions.length == 0){
	            return;
	        }
	        
	        for (var i = 0; i< this.instructions.length; i++){
	           var instr = this.instructions[i];
                if (instr.type == 'aim'){
	            
    	            //alert('aiming: ' + instr.toDirection + ' and turret is at '+this.turretDirection)
                    if(instr.toDirection == this.turretDirection){
    	                // instruction complete...
    	               instr.type = 'done';
    	                //return;
    	            }
    	            if ((instr.toDirection > this.turretDirection && (instr.toDirection - this.turretDirection) < 16)
    	                || (instr.toDirection < this.turretDirection && (this.turretDirection- instr.toDirection ) > 16)){
                        //alert(this.turnSpeed*0.05)
    	                this.turretDirection = this.turretDirection + this.turnSpeed*0.1;
    	                if((this.turretDirection-instr.toDirection)*(this.turretDirection + this.turnSpeed*0.1-instr.toDirection) <=0){
    	                    this.turretDirection = instr.toDirection;
    	                }
    	            } else {
    	                this.turretDirection = this.turretDirection - this.turnSpeed*0.1;
    	                if((this.turretDirection-instr.toDirection)*(this.turretDirection - this.turnSpeed*0.1-instr.toDirection) <=0){
    	                    this.turretDirection = instr.toDirection;
    	                }
    	            }
    	            if (this.turretDirection>31){
    	                this.turretDirection = 0;
    	            } else if(this.turretDirection<0){
    	                this.turretDirection = 31;
    	            }     
    	            
    	            //alert(this.turretDirection)   
    	        }
    	        
                if (instr.type == 'fire'){
                   // alert(this.fireCounter)
                    if (!this.bulletFiring){
                        this.bulletFiring = true;
                        if (this.weaponType == 'laser' && this.fireTarget && this.fireTarget.status != 'destroy'){
                            // Obelisk-style energy beam: instant hit, no projectile
                            sounds.play('laser');
                            var tgt = this.fireTarget;
                            var tx = tgt.x + (tgt.gridWidth ? tgt.gridWidth/2 : 0);
                            var ty = tgt.y + (tgt.gridHeight ? tgt.gridHeight/2 : 0);
                            game.lasers.push({x1:this.x+0.5, y1:this.y+0.1, x2:tx, y2:ty, age:0});
                            tgt.health -= Math.floor((this.damage||40) + 10*Math.random());
                            if (tgt.health <= 0){ tgt.status = 'destroy'; }
                            var self = this;
                            setTimeout(function(){ self.bulletFiring = false; }, this.reloadTime);
                        } else {
                            sounds.play(this.fireSound||'tank_fire');
                            var angle = (this.turretDirection/32)*2*Math.PI;                      
                            game.explosions.push({x:this.x+0.5-0.55*Math.sin(angle),y:this.y+0.5-0.55*Math.cos(angle),age:0,flash:true});
                            game.fireBullet({x:this.x+0.5,y:this.y+0.5,angle:angle,range:this.sight,source:this,damage:this.damage||10});
                        }
                    }
       	        }
   	        };
	    },
 	    add:function(details){
 	        var newTurret = {};
 	        var name = details.name;
 	        newTurret.team = game.currentLevel.team;
 	        $.extend(newTurret,this.types[name].defaults);

 	        $.extend(newTurret,this.types[name]);
 	        $.extend(newTurret,details);

 	        return newTurret;
 	    }
 	    
    }
	
	var ships = {
	    types:[],
	    load:function(name){
	        var shipType = {
	            name:name
	            
	        };
	        
	        
	    },
	    add:function(newShip){

	        $.extend(newShip,this.types[name]);
	        
	    }
	};

	var overlay = {
	    types:[],
	    overlayDetails:{
	        'tiberium':{
	            name:'tiberium',
	            count:2,
	            pixelWidth:24,
	            pixelHeight:24,
	            stageCount:12, 
	            gridOffsetX:0,
	            gridOffsetY:0,
	            imagesToLoad:[
        	        {name:'0',count:12},
        	        {name:'1',count:12}                 
        	    ]     
	        },
	        'tree':{
	            name:'tree',
	            count:1,
	            stageCount:10,
	            pixelWidth:48,
	            pixelHeight:48,
	            gridOffsetX:0,
	            gridOffsetY:-1,
	            imagesToLoad:[
	                {name:'0',count:10},
        	        {name:'1',count:10},
        	        {name:'2',count:10}                 
        	    ]
	        },
	        'trees':{
	            name:'trees',
	            count:1,
	            stageCount:10,
	            gridOffsetX:0,
	            gridOffsetY:-1,
	            pixelWidth:72,
	            pixelHeight:48,
	            imagesToLoad:[
	                {name:'0',count:10}                 
        	    ]
	        }       
	    },
	    loadSpriteSheet:loadSpriteSheet,
	    load:function(name){
	        var overlayType={
	            name:name,
	            draw:this.draw
	        }
	        var details = this.overlayDetails[name];
	        
	        this.loadSpriteSheet(overlayType,details,'tiles/temperate')
	        /*
	        var imageArray = [];
	        for(i=0;i<details.count;i++){
	            imageArray[i] = this.loadImageArray('tiles/temperate/'+name+'/'+name+'-'+i,details.stageCount,'.gif');
	        }
	        overlayType.imageArray = imageArray;
	        */
	        $.extend(overlayType,details)
	        this.types[name] = overlayType;
	    },
	    draw:function(){
	        
	        // Finally draw the top part with appropriate animation
	        var imageWidth = this.pixelWidth;
	        var imageHeight = this.pixelHeight;
	        
            var x =Math.round((this.x+this.gridOffsetX)*game.gridSize+game.viewportAdjustX);
	        var y = Math.round((this.y+this.gridOffsetY)*game.gridSize+game.viewportAdjustY);
            
	        var imageList = this.spriteArray[this.type];	            
	        var imageIndex = this.stage;
	        context.drawImage(this.spriteCanvas,(imageList.offset+imageIndex)*imageWidth,0,imageWidth,imageHeight,x,y,imageWidth,imageHeight);
	        if (this.name == 'tiberium'){
	            // Engine v3: sparkle driven by a gfxT hash (no Math.random per frame -
	            // per-frame rng calls would desynchronize seeded replays)
	            var tsh = (((game.gfxT||0)*2654435761 ^ (this.x+3)*40503 ^ (this.y+7)*2246822519) >>> 0);
	            if (tsh % 100 < 3){
	                context.fillStyle = 'rgba(190,255,170,0.85)';
	                context.fillRect(x + 4 + (tsh % (imageWidth-8)), y + 4 + ((tsh >> 7) % (imageHeight-8)), 2, 2);
	            }
	        }
	        return;
	    },
	    loadAll:function(){
	        this.load('tiberium');
	        this.load('tree');
	        this.load('trees');
	    },
	    add:function(details){
	        var newOverlay = {
	            type:0,
	            stage:0
	        };
	        var name = details.name;
	        
            $.extend(newOverlay,this.types[name]);
	        $.extend(newOverlay,details);  
	        return newOverlay;  
	    },
	    loaded:true,
	    preloadCount:0,
	    loadedCount:0,
	    preloadImage:preloadImage,
	    loadImageArray:loadImageArray
	}
	
	// ================= NAVAL GUNBOATS =================
	// Scripted warships: patrol waypoint lanes in open water and shell any
	// hostile they sight near the coast. Attackable, not player-orderable.
	var ships = {
	    add:function(details){
	        var ship = {
	            name:'gunboat',
	            label:'Gunboat',
	            type:'vehicle',
	            isShip:true,
	            team:game.currentLevel.team,
	            hitPoints:500, health:500,
	            sight:5, damage:16, reloadTime:1900,
	            primaryWeapon:1,
	            collisionRadius:6, softCollisionRadius:8,
	            pixelWidth:14, pixelHeight:28,
	            pixelOffsetX:-7, pixelOffsetY:-14,
	            pixelLeft:0, pixelTop:0,
	            wpIndex:0, heading:0, scanTimer:0,
	            status:'', selected:false, animationIndex:0,
	            speed: 0.045,
	            underPoint: underPoint,
	            drawSelection: drawSelection,
	            getLife: getLife,
	            move:function(){},
	            processOrders: ships.processOrders,
	            draw: ships.draw
	        };
	        $.extend(ship, details);
	        return ship;
	    },
	    processOrders:function(){
	        // waypoint patrol
	        var wp = this.waypoints[this.wpIndex];
	        var dx = wp.x - this.x, dy = wp.y - this.y;
	        var d = Math.pow(dx*dx+dy*dy, 0.5);
        if (d < 0.4){
            this.wpIndex = (this.wpIndex+1) % this.waypoints.length;
        } else {
            this.x += this.speed * dx/d;
            this.y += this.speed * dy/d;
            this.heading = Math.atan2(dx, -dy);
            // Engine v2: trailing wake rings in the water
            this.wakeT = (this.wakeT||0) + 1;
            if (this.wakeT % 6 == 0 && game.decals.length < fxCap(236)){
                game.decals.push({t:'wake', x:this.x - 3*this.speed*dx/d, y:this.y - 3*this.speed*dy/d, age:0});
            }
        }
	        // gunnery
	        this.scanTimer++;
	        if (this.scanTimer >= 8){
	            this.scanTimer = 0;
	            if (!this.bulletFiring){
	                var foes = findEnemiesInRange(this, 0);
	                if (foes.length){
	                    var foe = foes[0];
	                    var fx = foe.x + (foe.gridWidth?foe.gridWidth/2:0);
	                    var fy = foe.y + (foe.gridHeight?foe.gridHeight/2:0);
	                    var dir = findAngle({x:fx,y:fy}, this, 32);
	                    var angle = (dir/32)*2*Math.PI;
	                    sounds.play('tank_fire');
	                    game.fireBullet({x:this.x,y:this.y,angle:angle,range:this.sight,source:this,damage:this.damage});
	                }
	            }
	        }
	    },
	    draw:function(){
	        var px = this.x*game.gridSize + game.viewportAdjustX;
	        var py = this.y*game.gridSize + game.viewportAdjustY;
	        // wake
	        context.fillStyle = 'rgba(220,235,245,0.25)';
	        context.beginPath();
	        context.arc(px - 8*Math.sin(this.heading), py + 8*Math.cos(this.heading), 4, 0, 2*Math.PI);
	        context.fill();
	        var img = game.shipImage;
	        if (img && img.width){
	            context.save();
	            context.translate(px, py);
	            context.rotate(this.heading);
	            context.drawImage(img, -7, -14);
	            context.restore();
	        }
	        this.drawSelection();
	    }
	};
	
	// ================= AIR SUPPORT (Orca / Apache strafing runs) =================
	var airsupport = {
	    launch:function(gx, gy){
	        sounds.play('rotor');
	        var theta = Math.random()*2*Math.PI;
	        var dirx = Math.cos(theta), diry = Math.sin(theta);
	        for (var w=0; w<2; w++){
	            var ox = -diry*(w?1.4:-1.4), oy = dirx*(w?1.4:-1.4);
	            game.aircraft.push({
	                kind: game.currentLevel.team=='gdi' ? 'orca' : 'apache',
	                x: gx - dirx*19 + ox, y: gy - diry*19 + oy,
	                dx: dirx*0.42, dy: diry*0.42,
	                tx: gx + ox, ty: gy + oy,
	                team: game.currentLevel.team,
	                frame:0, done:false
	            });
	        }
	    },
	    damageAt:function(gx, gy, radius, dmg, team){
	        var hit = function(item, cx, cy){
	            if (item.team == team) return;
	            var d = Math.pow(Math.pow(cx-gx,2)+Math.pow(cy-gy,2),0.5);
	            if (d <= radius){
	                item.hitFlash = 3;
	                item.health -= Math.round(dmg*(0.7+0.6*Math.random()));
	                if (item.health <= 0){ item.status = 'destroy'; }
	            }
	        };
	        for (var i=game.units.length-1;i>=0;i--){ var u=game.units[i]; hit(u,u.x,u.y); }
	        for (var i=game.turrets.length-1;i>=0;i--){ var t=game.turrets[i]; hit(t,t.x+0.5,t.y+0.5); }
	        for (var i=game.buildings.length-1;i>=0;i--){ var b=game.buildings[i]; hit(b,b.x+b.gridWidth/2,b.y+b.gridHeight/2); }
	    },
    update:function(){
        for (var i=game.aircraft.length-1;i>=0;i--){
            var a = game.aircraft[i];
            if (game.step){
                a.x += a.dx; a.y += a.dy; a.frame++;
                // signed progress along flight axis relative to target
                var along = (a.x-a.tx)*a.dx + (a.y-a.ty)*a.dy;
                if (along > -3.5 && along < 2.0 && (a.frame%2)==0){
                    // strafing burst ahead of the aircraft
                    var jx = a.x + a.dx*3 + (Math.random()-0.5)*1.4;
                    var jy = a.y + a.dy*3 + (Math.random()-0.5)*1.4;
                    airsupport.damageAt(jx, jy, 0.8, 9, a.team);
                    game.explosions.push({x:jx,y:jy,age:0,big:false});
                    if (a.frame%8==0){ sounds.play('machine_gun'); }
                }
                if (along > 14){ game.aircraft.splice(i,1); continue; }
            }
            // draw above the fog: soft shadow + rotated sprite (every frame)
            var px = a.x*game.gridSize + game.viewportAdjustX;
            var py = a.y*game.gridSize + game.viewportAdjustY;
            if (game.shadowSprite){
                context.drawImage(game.shadowSprite, px+7-11, py+9-5, 22, 11);
            } else {
                context.fillStyle = 'rgba(0,0,0,0.25)';
                context.beginPath();
                context.arc(px+7,py+9,6,0,2*Math.PI);
                context.fill();
            }
            var img = game.airImages ? game.airImages[a.kind] : null;
	            if (img && img.width){
	                context.save();
	                context.translate(px, py);
	                context.rotate(Math.atan2(a.dx, -a.dy));
	                context.drawImage(img, (Math.floor(a.frame/2)%2)*24, 0, 24, 24, -12, -12, 24, 24);
	                context.restore();
	            }
	        }
	    }
	};
	
	// ================= CAMPAIGN DATA =================
	// Map grid is 31x31 (indices 0..30). Maps 02-06 are mirrored/rotated
	// builds of map01; terrain collision is derived with the same transforms.
	var MAPW = 30;
	var BASE_TERRAIN = [
	    {x1:0,y1:27,x2:30,y2:30,type:'water'},
	    {x1:0,y1:26,x2:6,y2:26,type:'water'},
	    {x1:0,y1:25,x2:5,y2:25,type:'water'},
	    {x1:0,y1:24,x2:4,y2:24,type:'water'},
	    {x1:29,y1:17,x2:30,y2:22,type:'mountain'},
	    {x1:7,y1:6,x2:8,y2:9,type:'mountain'},
	    {x1:8,y1:10,x2:9,y2:11,type:'mountain'},
	    {x1:9,y1:11,x2:10,y2:15,type:'mountain'},
	    {x1:10,y1:15,x2:11,y2:19,type:'mountain'},
	    {x1:11,y1:19,x2:12,y2:21,type:'mountain'},
	    {x1:12,y1:21,x2:14,y2:23,type:'mountain'},
	    {x1:12,y1:24,x2:13,y2:24,type:'mountain'},
	    {x1:14,y1:21,x2:17,y2:22,type:'mountain'},
	    {x1:16,y1:23,x2:16,y2:23,type:'mountain'}
	];
	var BASE_TREES = [
	    {x:10,y:10,name:'tree'},{x:16,y:3,name:'tree'},{x:14,y:2,name:'trees'},
	    {x:9,y:2,name:'trees'},{x:19,y:12,name:'trees'},{x:15,y:13,name:'trees'},
	    {x:0,y:1,name:'trees'},{x:2,y:1,name:'trees'},{x:4,y:1,name:'trees'},
	    {x:8,y:1,name:'tree'},{x:6,y:0,name:'tree'},{x:7,y:0,name:'tree'}
	];
	// o = {t:transpose, fx:flip x, fy:flip y}
	function tRects(o){
	    var out=[];
	    for (var i=0;i<BASE_TERRAIN.length;i++){
	        var r=BASE_TERRAIN[i];
	        var x1=r.x1,y1=r.y1,x2=r.x2,y2=r.y2,tmp;
	        if (o.t){ tmp=x1; x1=y1; y1=tmp; tmp=x2; x2=y2; y2=tmp; }
	        if (o.fx){ tmp=x1; x1=MAPW-x2; x2=MAPW-tmp; }
	        if (o.fy){ tmp=y1; y1=MAPW-y2; y2=MAPW-tmp; }
	        out.push({x1:x1,y1:y1,x2:x2,y2:y2,type:r.type});
	    }
	    return out;
	}
	function tTrees(o){
	    var out=[];
	    for (var i=0;i<BASE_TREES.length;i++){
	        var p=BASE_TREES[i];
	        var x=p.x,y=p.y,tmp;
	        if (o.t){ tmp=x; x=y; y=tmp; }
	        if (o.fx){ x=MAPW-x; }
	        if (o.fy){ y=MAPW-y; }
	        out.push({x:x,y:y,name:p.name});
	    }
	    return out;
	}
	function tib(x1,y1,x2,y2){
	    var out=[], s=[9,4,7,10,5,8,11,6,3], k=0;
	    for (var x=x1;x<=x2;x++){
	        for (var y=y1;y<=y2;y++){ out.push({x:x,y:y,name:'tiberium',stage:s[k%s.length]}); k++; }
	    }
	    return out;
	}
	var ALL_ITEMS = {
	    infantry:['minigunner','grenadier','rocket-soldier'],
	    buildings:['construction-yard','power-plant','refinery','weapons-factory',
	               'advanced-power-plant','tiberium-silo','hand-of-nod','barracks'],
	    vehicles:['mcv','harvester','light-tank','jeep','medium-tank','mammoth-tank',
	              'apc','buggy','flame-tank','vtol-gunship','mine'],
	    turrets:['gun-turret','guard-tower','obelisk']
	};
	var GDI_BUILD_1 = ['power-plant','advanced-power-plant','refinery','tiberium-silo',
	                   'weapons-factory','jeep','light-tank','harvester'];
	var GDI_BUILD_2 = GDI_BUILD_1.concat(['barracks','minigunner','grenadier','rocket-soldier']);
	var GDI_BUILD_3 = GDI_BUILD_2.concat(['guard-tower','medium-tank','apc']);
	var GDI_BUILD_4 = GDI_BUILD_3.concat(['mammoth-tank']);
	var NOD_BUILD_1 = ['power-plant','hand-of-nod','refinery','tiberium-silo',
	                   'weapons-factory','minigunner','buggy','light-tank','harvester'];
	var NOD_BUILD_2 = NOD_BUILD_1.concat(['advanced-power-plant','rocket-soldier']);
	var NOD_BUILD_3 = NOD_BUILD_2.concat(['flame-tank','gun-turret']);
	var NOD_BUILD_4 = NOD_BUILD_3.concat(['apc']);
	var NOD_BUILD_5 = NOD_BUILD_4.concat(['obelisk']);
	var SKIRMISH_MAPS = [
	    {label:'COASTAL STRIKE', mapUrl:'maps/gdi/map01.jpeg', o:{},
	     starts:[{x:22,y:19,vx:104,vy:220},{x:2,y:15,vx:0,vy:120}],
	     tib:[[27,11,29,15],[13,16,16,17]], lane:[[3,28.5],[27,28.5]]},
	    {label:'WESTERN SHORE', mapUrl:'maps/gdi/map02.jpeg', o:{fx:1},
	     starts:[{x:6,y:19,vx:0,vy:220},{x:26,y:15,vx:104,vy:120}],
	     tib:[[1,11,3,15],[14,16,17,17]], lane:[[3,28.5],[27,28.5]]},
	    {label:'NORTH RIDGE', mapUrl:'maps/gdi/map03.jpeg', o:{fy:1},
	     starts:[{x:22,y:9,vx:104,vy:0},{x:3,y:17,vx:0,vy:150}],
	     tib:[[27,15,29,19],[13,13,16,14]], lane:[[3,1.5],[27,1.5]]},
	    {label:'TEMPLE PLAIN', mapUrl:'maps/gdi/map04.jpeg', o:{fx:1,fy:1},
	     starts:[{x:6,y:9,vx:0,vy:0},{x:26,y:17,vx:104,vy:150}],
	     tib:[[1,15,3,19],[14,13,17,14]], lane:[[3,1.5],[27,1.5]]},
	    {label:'EASTERN CAPE', mapUrl:'maps/gdi/map05.jpeg', o:{t:1,fy:1},
	     starts:[{x:4,y:5,vx:0,vy:0},{x:2,y:22,vx:0,vy:264}],
	     tib:[[11,1,15,3],[16,14,17,17]], lane:[[28.5,3],[28.5,22]]},
	    {label:'SERPENT COVE', mapUrl:'maps/gdi/map06.jpeg', o:{t:1,fx:1},
	     starts:[{x:13,y:24,vx:16,vy:264},{x:25,y:3,vx:104,vy:0}],
	     tib:[[12,17,15,19],[27,14,29,16]], lane:[[1.5,3],[1.5,26]]}
	];
	function makeSkirmish(mapIndex, faction, scud, seed){
	    var localRng = localRngFrom(seed || 1);   // Engine v3: deterministic layout
	    var m = SKIRMISH_MAPS[mapIndex];
	    var eTeam = faction=='gdi' ? 'nod' : 'gdi';
	    var flip = localRng() < 0.5 ? 1 : 0;
	    var ps = m.starts[flip], es = m.starts[1-flip];
	    var terr = tRects(m.o);
	    var blockedCell = function(x,y){
	        if (x<0||y<0||x>30||y>30) return true;
	        for (var i=0;i<terr.length;i++){
	            var r = terr[i];
	            if (x>=r.x1 && x<=r.x2 && y>=r.y1 && y<=r.y2) return true;
	        }
	        return false;
	    };
	    var blockedRect = function(x,y,w,h){
	        for (var yy=y; yy<y+h; yy++){ for (var xx=x; xx<x+w; xx++){
	            if (blockedCell(xx,yy)) return true;
	        }}
	        return false;
	    };
	    var findSpot = function(cx,cy,w,h,cands){
	        for (var i=0;i<cands.length;i++){
	            var x = Math.round(cx+cands[i][0]), y = Math.round(cy+cands[i][1]);
	            if (!blockedRect(x,y,w,h)) return {x:x,y:y};
	        }
	        return {x:Math.round(cx),y:Math.round(cy)};
	    };
	    var pw = findSpot(es.x, es.y, 2, 2, [[0,3],[3,0],[-3,0],[4,2],[0,-3],[3,4]]);
	    var setup = {
	        buildings:[
	            {name:'construction-yard', team:eTeam, x:Math.round(es.x), y:Math.round(es.y)},
	            {name:'power-plant', team:eTeam, x:pw.x, y:pw.y}
	        ],
	        turrets:[], units:[], infantry:[],
	        ships: m.lane ? [{team:(localRng()<0.5?faction:eTeam),
	            x:m.lane[0][0], y:m.lane[0][1],
	            waypoints:[{x:m.lane[0][0],y:m.lane[0][1]},{x:m.lane[1][0],y:m.lane[1][1]}]}] : []
	    };
	    setup.units.push({name:'mcv', x:ps.x, y:ps.y, moveDirection:16,
	        orders:{type:'move',to:{x:Math.round(ps.x),y:Math.round(ps.y)+1}}});
	    var gcands = [[-2,2],[2,2],[-2,-2],[2,-2],[3,0],[-3,0],[0,3],[0,-3]];
	    var guard = faction=='gdi' ? 'medium-tank' : 'light-tank';
	    var g1 = findSpot(ps.x, ps.y, 1, 1, gcands);
	    var g2 = findSpot(ps.x, ps.y, 1, 1, gcands.slice().reverse());
	    setup.units.push({name:guard, x:g1.x, y:g1.y, orders:{type:'guard'}});
	    setup.units.push({name:guard, x:g2.x, y:g2.y, orders:{type:'guard'}});
	    // Engine v3: SCUD enemies field a mixed GDI/Nod doctrine (per-unit sprite row)
	    var scudPick = function(glist, nlist){
	        if (localRng() < 0.5){ return {name:glist[Math.floor(localRng()*glist.length)], row:'gdi'}; }
	        return {name:nlist[Math.floor(localRng()*nlist.length)], row:'nod'};
	    };
	    var eGuard = eTeam=='gdi' ? 'medium-tank' : 'light-tank';
	    var eGuardRow = null;
	    if (scud){
	        var egp = scudPick(['jeep','medium-tank','mammoth-tank'], ['buggy','light-tank','flame-tank']);
	        eGuard = egp.name; eGuardRow = egp.row;
	    }
	    var e1 = findSpot(es.x+1, es.y+1, 1, 1, gcands);
	    var e2 = findSpot(es.x+1, es.y+1, 1, 1, gcands.slice().reverse());
	    setup.units.push({name:eGuard, team:eTeam, factionRow:eGuardRow, x:e1.x, y:e1.y, orders:{type:'guard'}});
	    setup.units.push({name:eGuard, team:eTeam, factionRow:eGuardRow, x:e2.x, y:e2.y, orders:{type:'guard'}});
	    var e3 = findSpot(es.x+1, es.y+2, 1, 1, [[4,1],[-2,3],[3,-1],[1,4]]);
	    setup.infantry.push({name:'minigunner', team:eTeam, factionRow: scud ? (localRng()<0.5?'gdi':'nod') : null, x:e3.x, y:e3.y, orders:{type:'guard'}});
// Engine v3: enemy minefield along the water lane
	    if (m.lane){
	        var ln = m.lane;
	        if (ln[0][0] == ln[1][0]){
	            var mx = Math.round(ln[0][0]);
	            setup.mines = [{name:'mine',team:eTeam, x:mx, y:8}, {name:'mine',team:eTeam, x:mx, y:14}, {name:'mine',team:eTeam, x:mx, y:20}];
	        } else {
	            var my = Math.round(ln[0][1]);
	            setup.mines = [{name:'mine',team:eTeam, x:8, y:my}, {name:'mine',team:eTeam, x:14, y:my}, {name:'mine',team:eTeam, x:20, y:my}];
	        }
	    }
	    return {
	        mapUrl:m.mapUrl,
	        title:'SKIRMISH - '+m.label,
	        startingCash:5000,
	        terrain:tRects(m.o),
	        overlay:tTrees(m.o).concat(tib.apply(null,m.tib[0])).concat(tib.apply(null,m.tib[1])),
	        gridWidth:31, gridHeight:31,
	        team:faction,
	        viewport:{x:ps.vx, y:ps.vy},
	        objective:'Destroy the enemy operation.\nThey WILL rebuild - be thorough.',
	        briefing:[
	            'SKIRMISH: '+m.label,
	            '',
	            'An enemy MCV deployed here before you arrived.',
	            'Their engineers are already pouring concrete, and',
	            'their production lines will not stop on their own.',
	            '',
	            'Superweapons and air support are authorized on',
	            'both sides. Watch the water line.',
	            '',
	            'OBJECTIVE: Total destruction of the enemy force.'
	        ],
	        debrief:['The sector is clear. Well fought, Commander.'],
	        build: faction=='gdi' ? GDI_BUILD_4 : NOD_BUILD_5,
	        items: ALL_ITEMS,
	        superweapon: faction=='gdi' ? 'ion' : 'nuke',
	        airstrike:true,
	        aiSuper:{type: eTeam=='gdi' ? 'ion' : 'nuke', first:300, interval:220},
	        ai:{credits:4200, income:13, waveDelay:80, waveInterval:70, maxForce:12,
	            builder:true,
	            infantry: scud ? [{name:'minigunner',row:'gdi'},{name:'minigunner',row:'nod'},{name:'rocket-soldier',row:'gdi'},{name:'grenadier',row:'gdi'}] : (eTeam=='gdi' ? ['minigunner','grenadier','rocket-soldier'] : ['minigunner','rocket-soldier']),
	            vehicles: scud ? [{name:'jeep',row:'gdi'},{name:'light-tank',row:'nod'},{name:'medium-tank',row:'gdi'},{name:'buggy',row:'nod'},{name:'flame-tank',row:'nod'},{name:'mammoth-tank',row:'gdi'}] : (eTeam=='gdi' ? ['jeep','light-tank','medium-tank','mammoth-tank'] : ['buggy','light-tank','flame-tank']),
	    scud: !!scud},
	        setup:setup,
	        skirmish:true
	    };
	}

	// ================= OPERATION GENERATOR (missions 8-20) =================
	// Builds a full mission from a compact spec: terrain-aware base layout,
	// tiered garrison, patrols, navy, weather and support powers.
	function generateOp(spec, seed){
	    var localRng = localRngFrom(seed || specSeed(spec.id));   // Engine v3: deterministic layout
	    var m = SKIRMISH_MAPS[spec.map];
	    var faction = spec.faction;
	    var eTeam = faction=='gdi' ? 'nod' : 'gdi';
	    var terr = tRects(m.o);
	    var ps = m.starts[spec.side], es = m.starts[1-spec.side];
	    var placed = [];
	    var blockedCell = function(x,y){
	        if (x<0||y<0||x>30||y>30) return true;
	        for (var i=0;i<terr.length;i++){
	            var r = terr[i];
	            if (x>=r.x1 && x<=r.x2 && y>=r.y1 && y<=r.y2) return true;
	        }
	        return false;
	    };
	    var free = function(x,y,w,h){
	        for (var yy=y-1; yy<y+h+1; yy++){ for (var xx=x-1; xx<x+w+1; xx++){
	            if (yy>=y&&yy<y+h&&xx>=x&&xx<x+w && blockedCell(xx,yy)) return false;
	        }}
	        for (var i=0;i<placed.length;i++){
	            var p = placed[i];
	            if (x < p.x+p.w+1 && x+w+1 > p.x && y < p.y+p.h+1 && y+h+1 > p.y) return false;
	        }
	        return true;
	    };
	    var drop = function(cx,cy,w,h,ring){
	        for (var a=0;a<70;a++){
	            var r = a<8 ? 2+a*0.5 : 2+localRng()*ring;
	            var th = localRng()*2*Math.PI;
	            var x = Math.round(cx + r*Math.cos(th)), y = Math.round(cy + r*Math.sin(th));
	            if (free(x,y,w,h)){ placed.push({x:x,y:y,w:w,h:h}); return {x:x,y:y}; }
	        }
	        return null;
	    };
	    var setup = {buildings:[],turrets:[],units:[],infantry:[],ships:[]};
	    var addB = function(name, ring){
	        var det = buildings.buildingDetails[name];
	        var w = det.gridShape[0].length, h = det.gridShape.length;
	        var p = drop(es.x+1, es.y+1, w, h, ring||7);
	        if (p){ setup.buildings.push({name:name, team:eTeam, x:p.x, y:p.y}); }
	    };
	    var addT = function(name){
	        var p = drop(es.x+1, es.y+1, 1, 1, 9);
	        if (p){ setup.turrets.push({name:name, team:eTeam, x:p.x, y:p.y}); }
	    };
	    var cell = function(cx,cy,ring){
	        var p = drop(cx, cy, 1, 1, ring||6);
	        return p || {x:Math.round(cx), y:Math.round(cy)};
	    };
	    var tier = spec.tier;
	    // core structures (construction yard first, at the anchor itself)
	    placed.push({x:Math.round(es.x), y:Math.round(es.y), w:3, h:2});
	    setup.buildings.push({name:'construction-yard', team:eTeam, x:Math.round(es.x), y:Math.round(es.y)});
	    addB('power-plant',5);
	    addB('refinery',6);
	    addB(eTeam=='nod' ? 'hand-of-nod' : 'barracks', 6);
	    if (tier>=2){ addB('weapons-factory',7); addB('tiberium-silo',7); }
	    if (tier>=2){ addB('power-plant',7); }
	    if (tier>=3){ addB('advanced-power-plant',7); }
	    // defenses
	    var lightT = eTeam=='nod' ? 'gun-turret' : 'guard-tower';
	    var nT = 2 + tier + (tier>=4?2:0);
	    for (var i=0;i<nT;i++){ addT(lightT); }
	    if (eTeam=='nod' && tier>=3){ for (var i=0;i<(tier>=4?3:1);i++){ addT('obelisk'); } }
	    if (eTeam=='gdi' && tier>=3){ for (var i=0;i<(tier>=4?3:1);i++){ addT('guard-tower'); } }
	    // garrison
	    var vPool = eTeam=='nod'
	        ? (tier>=2 ? ['buggy','light-tank','flame-tank'] : ['buggy','light-tank'])
	        : (tier>=3 ? ['jeep','medium-tank','mammoth-tank'] : (tier>=2 ? ['jeep','light-tank','medium-tank'] : ['jeep','light-tank']));
	    var iPool = eTeam=='nod' ? ['minigunner','rocket-soldier'] : ['minigunner','grenadier','rocket-soldier'];
	    for (var i=0;i<1+tier;i++){
	        var gp = cell(es.x+1, es.y+1, 8);
	        setup.units.push({name:vPool[Math.floor(localRng()*vPool.length)], team:eTeam,
	            x:gp.x, y:gp.y, orders:{type:'guard'}});
	    }
	    for (var i=0;i<1+tier;i++){
	        var ip = cell(es.x+1, es.y+1, 8);
	        setup.infantry.push({name:iPool[Math.floor(localRng()*iPool.length)], team:eTeam,
	            x:ip.x, y:ip.y, orders:{type:'guard'}});
	    }
	    // patrols along the approach
	    var nPat = 1 + Math.floor(tier/2);
	    for (var i=0;i<nPat;i++){
	        var fa = 0.30 + 0.20*i, fb = Math.min(0.85, fa+0.25);
	        var pa = cell(es.x + (ps.x-es.x)*fa, es.y + (ps.y-es.y)*fa, 5);
	        var pb = cell(es.x + (ps.x-es.x)*fb, es.y + (ps.y-es.y)*fb, 5);
	        setup.units.push({name:vPool[Math.floor(localRng()*vPool.length)], team:eTeam,
	            x:pa.x, y:pa.y, orders:{type:'patrol',from:{x:pa.x,y:pa.y},to:{x:pb.x,y:pb.y}}});
	    }
	    // navy
	    if (spec.navy && m.lane){
	        if (spec.navy>=1){
	            setup.ships.push({team:eTeam, x:m.lane[1][0], y:m.lane[1][1],
	                waypoints:[{x:m.lane[0][0],y:m.lane[0][1]},{x:m.lane[1][0],y:m.lane[1][1]}]});
	        }
	        if (spec.navy>=2){
	            setup.ships.push({x:m.lane[0][0], y:m.lane[0][1],
	                waypoints:[{x:m.lane[0][0],y:m.lane[0][1]},{x:m.lane[1][0],y:m.lane[1][1]}]});
	        }
	    // Engine v3: enemy minefield along the water lane (navy operations)
	    if (m.lane){
	        var ln = m.lane;
	        if (ln[0][0] == ln[1][0]){
	            var mx = Math.round(ln[0][0]);
	            setup.mines = [{name:'mine',team:eTeam, x:mx, y:8}, {name:'mine',team:eTeam, x:mx, y:14}, {name:'mine',team:eTeam, x:mx, y:20}];
	        } else {
	            var my = Math.round(ln[0][1]);
	            setup.mines = [{name:'mine',team:eTeam, x:8, y:my}, {name:'mine',team:eTeam, x:14, y:my}, {name:'mine',team:eTeam, x:20, y:my}];
	        }
	    }
	    }
	    // player expedition force
	    var pcands = [[-2,2],[2,2],[-2,-2],[2,-2],[3,0],[-3,0],[0,3],[0,-3],[4,1],[-4,1]];
	    var pspot = function(k){
	        var c = pcands[k % pcands.length];
	        var x = Math.round(ps.x+c[0]), y = Math.round(ps.y+c[1]);
	        return blockedCell(x,y) ? {x:Math.round(ps.x),y:Math.round(ps.y)} : {x:x,y:y};
	    };
	    setup.units.push({name:'mcv', x:ps.x, y:ps.y, moveDirection:16,
	        orders:{type:'move',to:{x:Math.round(ps.x),y:Math.round(ps.y)+1}}});
	    var pForce = faction=='gdi'
	        ? (tier>=4 ? ['mammoth-tank','medium-tank','medium-tank','jeep','apc']
	           : tier>=3 ? ['medium-tank','medium-tank','jeep','apc']
	           : tier>=2 ? ['light-tank','light-tank','medium-tank','jeep'] : ['light-tank','light-tank','jeep'])
	        : (tier>=4 ? ['flame-tank','flame-tank','light-tank','buggy','apc']
	           : tier>=3 ? ['flame-tank','light-tank','buggy','apc']
	           : tier>=2 ? ['light-tank','buggy','buggy','flame-tank'] : ['light-tank','buggy','buggy']);
	    for (var i=0;i<pForce.length;i++){
	        var sp = pspot(i);
	        setup.units.push({name:pForce[i], x:sp.x, y:sp.y, orders:{type:'guard'}});
	    }
	    var pInf = faction=='gdi' ? ['minigunner','minigunner','rocket-soldier'] : ['minigunner','rocket-soldier'];
	    for (var i=0;i<Math.min(pInf.length,1+tier);i++){
	        var sp = pspot(i+5);
	        setup.infantry.push({name:pInf[i], x:sp.x, y:sp.y, orders:{type:'guard'}});
	    }
	    return {
	        mapUrl:m.mapUrl,
	        title:spec.t,
	        startingCash:3200 + tier*900,
	        terrain:terr,
	        overlay:tTrees(m.o).concat(tib.apply(null,m.tib[0])).concat(tib.apply(null,m.tib[1])),
	        gridWidth:31, gridHeight:31,
	        team:faction,
	        viewport:{x:ps.vx, y:ps.vy},
	        ambient:spec.amb||null,
	        objective:spec.obj,
	        briefing:spec.br,
	        debrief:spec.db,
	        build: faction=='gdi' ? GDI_BUILD_4 : NOD_BUILD_5,
	        items: ALL_ITEMS,
	        airstrike:true,
	        superweapon: tier>=3 ? (faction=='gdi' ? 'ion' : 'nuke') : null,
	        aiSuper: tier>=4 ? {type:(eTeam=='gdi'?'ion':'nuke'), first:150, interval:170} : null,
	        ai:{credits:1400+tier*1500, income:3+tier*3,
	            waveDelay:76-tier*6, waveInterval:80-tier*7,
	            maxForce:5+tier*3, builder:tier>=4,
	            infantry:iPool, vehicles:vPool},
	        setup:setup
	    };
	}
	
	var levels = {
	    levelDetails : {
	        // ================= GDI CAMPAIGN =================
	        "gdi1" :{
	            mapUrl: 'maps/gdi/map01.jpeg',
	            title:'LANDFALL',
	            startingCash:3000,
	            terrain : tRects({}),
	            overlay: tTrees({}).concat(tib(27,11,29,15)).concat(tib(13,16,16,17)),
	            gridWidth:31, gridHeight:31, team:'gdi',
	            viewport:{x:96,y:264},
	            objective:'Establish a base and destroy\nall Nod forces in the area.',
	            briefing:[
	                'SARPEDON PENINSULA - 04:13 LOCAL',
	                '',
	                'Commander, the Brotherhood of Nod has seized the',
	                'Sarpedon coast. A listening post on this shore is',
	                'feeding raider cells the route of every GDI convoy',
	                'in the eastern Mediterranean.',
	                '',
	                'Gunboats will land your MCV on the southern beach.',
	                'Deploy it, raise a base, and fund the operation from',
	                'the local tiberium fields.',
	                '',
	                'OBJECTIVE: Destroy all Nod forces in the area.'
	            ],
	            debrief:[
	                'Beachhead secured. The listening post is off the air',
	                'and convoy routes have gone dark to Nod.',
	                '',
	                'Intercepted traffic points to a Black Hand training',
	                'camp further up the coast.',
	                '',
	                'They know we are here, Commander.'
	            ],
	            build:GDI_BUILD_1,
	            items: ALL_ITEMS,
	            ai:{credits:1200,income:4,waveDelay:70,waveInterval:80,maxForce:5,
	                infantry:['minigunner'],vehicles:['light-tank']},
	            setup:{
	                buildings:[
	                    {name:'refinery',team:'nod',x:26,y:8,health:300},
	                    {name:'construction-yard',team:'nod',x:1,y:14},
	                    {name:'power-plant',team:'nod',x:5,y:14},
	                    {name:'hand-of-nod',team:'nod',x:5,y:19}
	                ],
	                turrets:[
	                    {name:'gun-turret',x:8,y:6,turretDirection:16,team:'nod'},
	                    {name:'gun-turret',x:9,y:3,turretDirection:16,team:'nod'},
	                    {name:'gun-turret',x:7,y:5,turretDirection:16,team:'nod'},
	                    {name:'gun-turret',x:8,y:2,turretDirection:16,team:'nod'},
	                    {name:'gun-turret',x:16,y:25,turretDirection:24,team:'nod'},
	                    {name:'gun-turret',x:13,y:26,turretDirection:24,team:'nod'},
	                    {name:'gun-turret',x:11,y:23,turretDirection:18,team:'nod'},
	                    {name:'gun-turret',x:10,y:24,turretDirection:20,team:'nod'},
	                    {name:'gun-turret',x:9,y:25,turretDirection:24,team:'nod'}
	                ],
	                units:[
	                    {name:'light-tank',x:5,y:6,team:'nod',orders:{type:'patrol',from:{x:9,y:24},to:{x:12,y:8}}},
	                    {name:'light-tank',x:2,y:20,team:'nod',orders:{type:'patrol',from:{x:2,y:5},to:{x:6,y:20}}},
	                    {name:'light-tank',x:5,y:10,team:'nod',orders:{type:'patrol',from:{x:17,y:12},to:{x:22,y:2}}},
	                    {name:'light-tank',x:4,y:23,team:'nod',orders:{type:'patrol',from:{x:4,y:23},to:{x:22,y:25}}},
	                    {name:'mcv',x:23.5,y:23.5,moveDirection:0,orders:{type:'move',to:{x:23,y:21}}},
	                    {name:'light-tank',x:23,y:26,moveDirection:0,orders:{type:'move',to:{x:22,y:23}}},
	                    {name:'light-tank',x:24,y:26,moveDirection:0,orders:{type:'move',to:{x:24,y:23}}}
	                ],
	                infantry:[
	                    {name:'minigunner',x:6,y:22,team:'nod',orders:{type:'guard'}},
	                    {name:'minigunner',x:5,y:22,team:'nod',orders:{type:'guard'}}
	                ],
	                ships:[
	                    {x:4,y:28.5,waypoints:[{x:4,y:28.5},{x:27,y:28.5}]}
	                ]
	            }
	        },
	        "gdi2" :{
	            mapUrl: 'maps/gdi/map02.jpeg',
	            title:'SCORCHED SANDS',
	            startingCash:4000,
	            terrain : tRects({fx:1}),
	            overlay: tTrees({fx:1}).concat(tib(1,11,3,15)).concat(tib(14,16,17,17)),
	            gridWidth:31, gridHeight:31, team:'gdi',
	            viewport:{x:8,y:264},
	            objective:'Destroy the Hand of Nod and\nall Black Hand forces.',
	            briefing:[
	                'They answered us in fire, Commander.',
	                '',
	                'A Black Hand flame column burned three fishing',
	                'villages overnight. The militants are trained and',
	                'armed at a Hand of Nod east of your landing zone.',
	                '',
	                'GDI Command has authorized infantry operations.',
	                'BARRACKS, MINIGUNNERS, GRENADIERS and ROCKET',
	                'SOLDIERS are now available to you.',
	                '',
	                'Watch for flame tanks. Keep your infantry spread.',
	                '',
	                'OBJECTIVE: Raze the camp. Leave nothing standing.'
	            ],
	            debrief:[
	                'The camp is ash and the flame column is scrap.',
	                'Refugees are already returning to the coast.',
	                '',
	                'Recon has found where the money comes from:',
	                'a fortified tiberium harvesting operation dug in',
	                'behind Iron Ridge.'
	            ],
	            build:GDI_BUILD_2,
	            items: ALL_ITEMS,
	            ai:{credits:2200,income:6,waveDelay:60,waveInterval:70,maxForce:8,
	                infantry:['minigunner','grenadier'],vehicles:['buggy','light-tank','flame-tank']},
	            setup:{
	                buildings:[
	                    {name:'refinery',team:'nod',x:2,y:8,health:300},
	                    {name:'construction-yard',team:'nod',x:27,y:14},
	                    {name:'power-plant',team:'nod',x:24,y:14},
	                    {name:'tiberium-silo',team:'nod',x:27,y:12},
	                    {name:'hand-of-nod',team:'nod',x:24,y:19}
	                ],
	                turrets:[
	                    {name:'gun-turret',x:22,y:6,turretDirection:16,team:'nod'},
	                    {name:'gun-turret',x:21,y:3,turretDirection:16,team:'nod'},
	                    {name:'gun-turret',x:23,y:5,turretDirection:16,team:'nod'},
	                    {name:'gun-turret',x:14,y:25,turretDirection:8,team:'nod'},
	                    {name:'gun-turret',x:17,y:26,turretDirection:8,team:'nod'},
	                    {name:'gun-turret',x:19,y:23,turretDirection:12,team:'nod'},
	                    {name:'gun-turret',x:20,y:24,turretDirection:10,team:'nod'},
	                    {name:'guard-tower',x:22,y:13,team:'nod'},
	                    {name:'guard-tower',x:21,y:25,team:'nod'}
	                ],
	                units:[
	                    {name:'light-tank',x:25,y:7,team:'nod',orders:{type:'patrol',from:{x:21,y:24},to:{x:18,y:8}}},
	                    {name:'light-tank',x:28,y:20,team:'nod',orders:{type:'patrol',from:{x:28,y:5},to:{x:24,y:20}}},
	                    {name:'buggy',x:25,y:10,team:'nod',orders:{type:'patrol',from:{x:13,y:12},to:{x:8,y:2}}},
	                    {name:'buggy',x:26,y:23,team:'nod',orders:{type:'patrol',from:{x:26,y:23},to:{x:8,y:25}}},
	                    {name:'flame-tank',x:25,y:17,team:'nod',orders:{type:'guard'}},
	                    {name:'mcv',x:6.5,y:23.5,moveDirection:0,orders:{type:'move',to:{x:7,y:21}}},
	                    {name:'light-tank',x:7,y:26,moveDirection:0,orders:{type:'move',to:{x:8,y:23}}},
	                    {name:'light-tank',x:6,y:26,moveDirection:0,orders:{type:'move',to:{x:5,y:23}}},
	                    {name:'jeep',x:5,y:25,moveDirection:0,orders:{type:'move',to:{x:7,y:24}}}
	                ],
	                infantry:[
	                    {name:'minigunner',x:25,y:22,team:'nod',orders:{type:'guard'}},
	                    {name:'minigunner',x:26,y:22,team:'nod',orders:{type:'guard'}},
	                    {name:'grenadier',x:24,y:23,team:'nod',orders:{type:'guard'}}
	                ]
	            }
	        },
	        "gdi3" :{
	            mapUrl: 'maps/gdi/map03.jpeg',
	            title:'IRON RIDGE',
	            startingCash:4500,
	            terrain : tRects({fy:1}),
	            overlay: tTrees({fy:1}).concat(tib(27,15,29,19)).concat(tib(13,13,16,14)),
	            gridWidth:31, gridHeight:31, team:'gdi',
	            viewport:{x:96,y:0},
	            objective:'Destroy the Nod harvesting operation\nand its garrison.',
	            briefing:[
	                'This is the war chest, Commander.',
	                '',
	                'Behind Iron Ridge, Nod harvests tiberium around',
	                'the clock. The compound bristles with gun turrets',
	                'and the garrison is dug in on high ground.',
	                '',
	                'Command has released MEDIUM TANKS, the APC and',
	                'GUARD TOWER fortifications to your theater.',
	                '',
	                'Break the ridge line, gut their economy, and clear',
	                'the garrison to the last man.',
	                '',
	                'OBJECTIVE: Destroy all Nod structures and forces.'
	            ],
	            debrief:[
	                'Iron Ridge has fallen, and the Brotherhood treasury',
	                'burns with it. Their raider cells are cut off, unpaid',
	                'and deserting.',
	                '',
	                'One target remains in the interior: the regional',
	                'command fortress at Temple Gate, held by Colonel',
	                'Sarran of the Black Hand.'
	            ],
	            build:GDI_BUILD_3,
	            items: ALL_ITEMS,
	            ai:{credits:3500,income:8,waveDelay:55,waveInterval:60,maxForce:11,
	                infantry:['minigunner','grenadier','rocket-soldier'],
	                vehicles:['light-tank','buggy','flame-tank']},
	            setup:{
	                buildings:[
	                    {name:'refinery',team:'nod',x:26,y:20},
	                    {name:'construction-yard',team:'nod',x:1,y:15},
	                    {name:'power-plant',team:'nod',x:5,y:15},
	                    {name:'advanced-power-plant',team:'nod',x:2,y:19},
	                    {name:'tiberium-silo',team:'nod',x:5,y:12},
	                    {name:'hand-of-nod',team:'nod',x:5,y:9}
	                ],
	                turrets:[
	                    {name:'gun-turret',x:8,y:24,turretDirection:16,team:'nod'},
	                    {name:'gun-turret',x:9,y:27,turretDirection:16,team:'nod'},
	                    {name:'gun-turret',x:7,y:25,turretDirection:16,team:'nod'},
	                    {name:'gun-turret',x:16,y:5,turretDirection:24,team:'nod'},
	                    {name:'gun-turret',x:13,y:4,turretDirection:24,team:'nod'},
	                    {name:'gun-turret',x:11,y:7,turretDirection:20,team:'nod'},
	                    {name:'gun-turret',x:10,y:6,turretDirection:20,team:'nod'},
	                    {name:'gun-turret',x:27,y:22,turretDirection:0,team:'nod'},
	                    {name:'guard-tower',x:3,y:12,team:'nod'},
	                    {name:'guard-tower',x:8,y:16,team:'nod'},
	                    {name:'guard-tower',x:26,y:18,team:'nod'}
	                ],
	                units:[
	                    {name:'light-tank',x:5,y:22,team:'nod',orders:{type:'patrol',from:{x:9,y:6},to:{x:12,y:22}}},
	                    {name:'light-tank',x:2,y:10,team:'nod',orders:{type:'patrol',from:{x:2,y:25},to:{x:6,y:10}}},
	                    {name:'light-tank',x:5,y:20,team:'nod',orders:{type:'patrol',from:{x:17,y:18},to:{x:22,y:26}}},
	                    {name:'buggy',x:4,y:7,team:'nod',orders:{type:'patrol',from:{x:4,y:7},to:{x:22,y:5}}},
	                    {name:'buggy',x:20,y:20,team:'nod',orders:{type:'patrol',from:{x:20,y:20},to:{x:25,y:12}}},
	                    {name:'flame-tank',x:3,y:13,team:'nod',orders:{type:'guard'}},
	                    {name:'flame-tank',x:24,y:20,team:'nod',orders:{type:'guard'}},
	                    {name:'mcv',x:23.5,y:6.5,moveDirection:16,orders:{type:'move',to:{x:23,y:9}}},
	                    {name:'light-tank',x:23,y:4,moveDirection:16,orders:{type:'move',to:{x:22,y:8}}},
	                    {name:'light-tank',x:24,y:4,moveDirection:16,orders:{type:'move',to:{x:25,y:8}}},
	                    {name:'jeep',x:26,y:4,moveDirection:16,orders:{type:'move',to:{x:26,y:8}}},
	                    {name:'apc',x:21,y:4,moveDirection:16,orders:{type:'move',to:{x:20,y:8}}}
	                ],
	                infantry:[
	                    {name:'minigunner',x:6,y:13,team:'nod',orders:{type:'guard'}},
	                    {name:'minigunner',x:7,y:13,team:'nod',orders:{type:'guard'}},
	                    {name:'rocket-soldier',x:2,y:18,team:'nod',orders:{type:'guard'}},
	                    {name:'rocket-soldier',x:25,y:22,team:'nod',orders:{type:'guard'}}
	                ]
	            }
	        },
	        "gdi4" :{
	            mapUrl: 'maps/gdi/map04.jpeg',
	            title:'TEMPLE GATE',
	            airstrike:true,
	            startingCash:5000,
	            terrain : tRects({fx:1,fy:1}),
	            overlay: tTrees({fx:1,fy:1}).concat(tib(1,15,3,19)).concat(tib(14,13,17,14)),
	            gridWidth:31, gridHeight:31, team:'gdi',
	            viewport:{x:8,y:0},
	            objective:'Erase the Temple Gate compound.\nDestroy everything Nod.',
	            briefing:[
	                'This is the big door, Commander. Kick it in.',
	                '',
	                'Colonel Sarran commands the peninsula from a',
	                'fortress compound at Temple Gate. Turret lines,',
	                'tower emplacements, flame armor - everything the',
	                'Brotherhood has left stands between you and him.',
	                '',
	                'For this assault GDI releases the X-66 MAMMOTH',
	                'TANK to your command.',
	                '',
	                'No terms. No retreat. Bring it down.',
	                '',
	                'OBJECTIVE: Erase the Temple Gate compound.'
	            ],
	            debrief:[
	                'Temple Gate has fallen - but the Colonel was not',
	                'among the dead.',
	                '',
	                'Recon tracked a remnant column of the Black Hand',
	                'to a cove on the eastern shore. They dug in with',
	                'everything they salvaged, including captured GDI',
	                'Mammoths.',
	                '',
	                'Finish this, Commander.'
	            ],
	            build:GDI_BUILD_4,
	            items: ALL_ITEMS,
	            ai:{credits:5000,income:10,waveDelay:45,waveInterval:55,maxForce:14,
	                infantry:['minigunner','rocket-soldier'],
	                vehicles:['light-tank','flame-tank','buggy']},
	            setup:{
	                buildings:[
	                    {name:'construction-yard',team:'nod',x:27,y:15},
	                    {name:'power-plant',team:'nod',x:24,y:15},
	                    {name:'power-plant',team:'nod',x:27,y:12},
	                    {name:'advanced-power-plant',team:'nod',x:24,y:12},
	                    {name:'hand-of-nod',team:'nod',x:24,y:9},
	                    {name:'refinery',team:'nod',x:24,y:18},
	                    {name:'weapons-factory',team:'nod',x:27,y:21},
	                    {name:'tiberium-silo',team:'nod',x:25,y:24}
	                ],
	                turrets:[
	                    {name:'gun-turret',x:14,y:5,turretDirection:16,team:'nod'},
	                    {name:'gun-turret',x:17,y:4,turretDirection:16,team:'nod'},
	                    {name:'gun-turret',x:19,y:7,turretDirection:16,team:'nod'},
	                    {name:'gun-turret',x:20,y:6,turretDirection:16,team:'nod'},
	                    {name:'gun-turret',x:23,y:10,turretDirection:8,team:'nod'},
	                    {name:'gun-turret',x:22,y:14,turretDirection:8,team:'nod'},
	                    {name:'gun-turret',x:22,y:18,turretDirection:8,team:'nod'},
	                    {name:'gun-turret',x:24,y:22,turretDirection:8,team:'nod'},
	                    {name:'guard-tower',x:22,y:11,team:'nod'},
	                    {name:'guard-tower',x:23,y:16,team:'nod'},
	                    {name:'guard-tower',x:25,y:21,team:'nod'},
	                    {name:'guard-tower',x:19,y:17,team:'nod'}
	                ],
	                units:[
	                    {name:'light-tank',x:16,y:12,team:'nod',orders:{type:'patrol',from:{x:16,y:12},to:{x:10,y:20}}},
	                    {name:'light-tank',x:18,y:20,team:'nod',orders:{type:'patrol',from:{x:18,y:20},to:{x:15,y:25}}},
	                    {name:'light-tank',x:16,y:14,team:'nod',orders:{type:'patrol',from:{x:16,y:14},to:{x:8,y:12}}},
	                    {name:'buggy',x:12,y:26,team:'nod',orders:{type:'patrol',from:{x:12,y:26},to:{x:26,y:26}}},
	                    {name:'buggy',x:10,y:8,team:'nod',orders:{type:'patrol',from:{x:10,y:8},to:{x:19,y:13}}},
	                    {name:'flame-tank',x:24,y:11,team:'nod',orders:{type:'guard'}},
	                    {name:'flame-tank',x:26,y:20,team:'nod',orders:{type:'guard'}},
	                    {name:'flame-tank',x:21,y:22,team:'nod',orders:{type:'guard'}},
	                    {name:'mcv',x:6.5,y:6.5,moveDirection:16,orders:{type:'move',to:{x:6,y:9}}},
	                    {name:'medium-tank',x:4,y:7,moveDirection:16,orders:{type:'move',to:{x:4,y:10}}},
	                    {name:'medium-tank',x:9,y:7,moveDirection:16,orders:{type:'move',to:{x:9,y:10}}},
	                    {name:'jeep',x:11,y:6,moveDirection:16,orders:{type:'move',to:{x:11,y:9}}}
	                ],
	                infantry:[
	                    {name:'minigunner',x:2,y:8,orders:{type:'move',to:{x:3,y:10}}},
	                    {name:'minigunner',x:3,y:8,orders:{type:'move',to:{x:2,y:10}}},
	                    {name:'rocket-soldier',x:25,y:11,team:'nod',orders:{type:'guard'}},
	                    {name:'rocket-soldier',x:23,y:20,team:'nod',orders:{type:'guard'}},
	                    {name:'minigunner',x:26,y:11,team:'nod',orders:{type:'guard'}},
	                    {name:'minigunner',x:21,y:24,team:'nod',orders:{type:'guard'}}
	                ]
	            }
	        },
	        "gdi5" :{
	            mapUrl: 'maps/gdi/map05.jpeg',
	            title:'AFTERSHOCK',
	            airstrike:true,
	            startingCash:6000,
	            terrain : tRects({t:1,fy:1}),
	            overlay: tTrees({t:1,fy:1}).concat(tib(11,1,15,3)).concat(tib(16,14,17,17)),
	            gridWidth:31, gridHeight:31, team:'gdi',
	            viewport:{x:0,y:0},
	            objective:'Hunt down the Black Hand remnant.\nLeave no survivors.',
	            briefing:[
	                'One column left, Commander. The worst of them.',
	                '',
	                'Sarran\'s remnant guard reached a cove on the',
	                'eastern shore with everything they salvaged from',
	                'Temple Gate - including two captured Mammoths',
	                'flying the scorpion tail.',
	                '',
	                'They are cornered, fanatical, and expecting you.',
	                '',
	                'All GDI assets are released. Hunt them down.',
	                '',
	                'OBJECTIVE: Destroy the remnant. No survivors.'
	            ],
	            debrief:[
	                'The cove is silent, and the last Black Hand',
	                'column is gone.',
	                '',
	                'But the sweep of the wreckage found what they',
	                'were guarding: launch codes. Sensors traced a',
	                'fission signature to a buried silo complex on',
	                'the northern cape - fueled, armed, and counting.',
	                '',
	                'There is no time for a siege, Commander.'
	            ],
	            build:GDI_BUILD_4,
	            superweapon:'ion',
	            items: ALL_ITEMS,
	            ai:{credits:6000,income:12,waveDelay:40,waveInterval:50,maxForce:16,
	                infantry:['minigunner','rocket-soldier'],
	                vehicles:['light-tank','flame-tank','buggy','mammoth-tank']},
	            setup:{
	                buildings:[
	                    {name:'construction-yard',team:'nod',x:2,y:24},
	                    {name:'power-plant',team:'nod',x:6,y:24},
	                    {name:'hand-of-nod',team:'nod',x:1,y:26},
	                    {name:'weapons-factory',team:'nod',x:5,y:26},
	                    {name:'refinery',team:'nod',x:1,y:20},
	                    {name:'tiberium-silo',team:'nod',x:8,y:26}
	                ],
	                turrets:[
	                    {name:'gun-turret',x:9,y:24,turretDirection:0,team:'nod'},
	                    {name:'gun-turret',x:4,y:22,turretDirection:0,team:'nod'},
	                    {name:'gun-turret',x:1,y:18,turretDirection:0,team:'nod'},
	                    {name:'gun-turret',x:10,y:26,turretDirection:0,team:'nod'},
	                    {name:'gun-turret',x:12,y:24,turretDirection:0,team:'nod'},
	                    {name:'gun-turret',x:3,y:17,turretDirection:0,team:'nod'}
	                ],
	                units:[
	                    {name:'mammoth-tank',x:8,y:25,team:'nod',orders:{type:'guard'}},
	                    {name:'mammoth-tank',x:3,y:19,team:'nod',orders:{type:'guard'}},
	                    {name:'flame-tank',x:4,y:26,team:'nod',orders:{type:'guard'}},
	                    {name:'flame-tank',x:11,y:25,team:'nod',orders:{type:'guard'}},
	                    {name:'buggy',x:12,y:27,team:'nod',orders:{type:'patrol',from:{x:12,y:27},to:{x:23,y:25}}},
	                    {name:'buggy',x:14,y:22,team:'nod',orders:{type:'patrol',from:{x:14,y:22},to:{x:3,y:10}}},
	                    {name:'light-tank',x:2,y:12,team:'nod',orders:{type:'patrol',from:{x:2,y:12},to:{x:12,y:16}}},
	                    {name:'light-tank',x:16,y:24,team:'nod',orders:{type:'patrol',from:{x:16,y:24},to:{x:22,y:20}}},
	                    {name:'mcv',x:4,y:4,moveDirection:16,orders:{type:'move',to:{x:4,y:6}}},
	                    {name:'mammoth-tank',x:2,y:6,moveDirection:16,orders:{type:'move',to:{x:2,y:8}}},
	                    {name:'medium-tank',x:6,y:6,moveDirection:16,orders:{type:'move',to:{x:6,y:8}}},
	                    {name:'medium-tank',x:8,y:5,moveDirection:16,orders:{type:'move',to:{x:8,y:8}}},
	                    {name:'jeep',x:10,y:4,moveDirection:16,orders:{type:'move',to:{x:10,y:7}}}
	                ],
	                infantry:[
	                    {name:'minigunner',x:2,y:4,orders:{type:'move',to:{x:2,y:5}}},
	                    {name:'minigunner',x:3,y:4,orders:{type:'move',to:{x:3,y:5}}},
	                    {name:'rocket-soldier',x:5,y:3,orders:{type:'move',to:{x:5,y:5}}},
	                    {name:'rocket-soldier',x:2,y:23,team:'nod',orders:{type:'guard'}},
	                    {name:'rocket-soldier',x:5,y:25,team:'nod',orders:{type:'guard'}},
	                    {name:'minigunner',x:3,y:26,team:'nod',orders:{type:'guard'}},
	                    {name:'minigunner',x:10,y:27,team:'nod',orders:{type:'guard'}}
	                ]
	            }
	        },
	        // ================= NOD CAMPAIGN =================
	        "nod1" :{
	            mapUrl: 'maps/gdi/map03.jpeg',
	            title:'THE SERPENT WAKES',
	            startingCash:3000,
	            terrain : tRects({fy:1}),
	            overlay: tTrees({fy:1}).concat(tib(27,15,29,19)).concat(tib(13,13,16,14)),
	            gridWidth:31, gridHeight:31, team:'nod',
	            viewport:{x:96,y:0},
	            objective:'Establish a foothold and burn the\nGDI observation post.',
	            briefing:[
	                'Welcome to Sarpedon, Brother Commander.',
	                '',
	                'GDI keeps an observation post above the western',
	                'valley, cataloguing every boat, every truck, every',
	                'brother who moves along this coast.',
	                '',
	                'The Brotherhood does not tolerate being watched.',
	                '',
	                'Land quietly, raise a foothold, and let the tiberium',
	                'in these hills pay for their eviction.',
	                '',
	                'OBJECTIVE: Destroy the GDI post. All of it.'
	            ],
	            debrief:[
	                'The watchers are blind, and the valley is ours.',
	                '',
	                'Colonel Sarran sends his regard, Brother. The',
	                'harvest fields to the east are next - GDI guards',
	                'them like a bank vault.',
	                '',
	                'Banks can be broken.'
	            ],
	            build:NOD_BUILD_1,
	            items: ALL_ITEMS,
	            ai:{credits:900,income:3,waveDelay:80,waveInterval:90,maxForce:4,
	                infantry:['minigunner','grenadier'],vehicles:['jeep']},
	            setup:{
	                buildings:[
	                    {name:'construction-yard',team:'gdi',x:1,y:15},
	                    {name:'power-plant',team:'gdi',x:5,y:15},
	                    {name:'barracks',team:'gdi',x:5,y:9},
	                    {name:'refinery',team:'gdi',x:26,y:20,health:350},
	                    {name:'tiberium-silo',team:'gdi',x:2,y:12}
	                ],
	                turrets:[
	                    {name:'guard-tower',x:3,y:12,team:'gdi'},
	                    {name:'guard-tower',x:8,y:16,team:'gdi'},
	                    {name:'guard-tower',x:16,y:5,team:'gdi'},
	                    {name:'guard-tower',x:13,y:4,team:'gdi'},
	                    {name:'guard-tower',x:11,y:7,team:'gdi'},
	                    {name:'guard-tower',x:26,y:18,team:'gdi'}
	                ],
	                units:[
	                    {name:'jeep',x:5,y:22,team:'gdi',orders:{type:'patrol',from:{x:9,y:6},to:{x:12,y:22}}},
	                    {name:'jeep',x:4,y:7,team:'gdi',orders:{type:'patrol',from:{x:4,y:7},to:{x:22,y:5}}},
	                    {name:'light-tank',x:5,y:20,team:'gdi',orders:{type:'patrol',from:{x:17,y:18},to:{x:22,y:26}}},
	                    {name:'mcv',x:23.5,y:6.5,moveDirection:16,orders:{type:'move',to:{x:23,y:9}}},
	                    {name:'buggy',x:22,y:4,moveDirection:16,orders:{type:'move',to:{x:21,y:8}}},
	                    {name:'buggy',x:25,y:4,moveDirection:16,orders:{type:'move',to:{x:25,y:8}}}
	                ],
	                infantry:[
	                    {name:'minigunner',x:6,y:12,team:'gdi',orders:{type:'guard'}},
	                    {name:'minigunner',x:7,y:12,team:'gdi',orders:{type:'guard'}},
	                    {name:'grenadier',x:2,y:18,team:'gdi',orders:{type:'guard'}},
	                    {name:'minigunner',x:21,y:5,orders:{type:'move',to:{x:21,y:8}}},
	                    {name:'minigunner',x:26,y:5,orders:{type:'move',to:{x:26,y:8}}}
	                ]
	            }
	        },
	        "nod2" :{
	            mapUrl: 'maps/gdi/map02.jpeg',
	            title:'TIBERIUM TITHE',
	            startingCash:3500,
	            terrain : tRects({fx:1}),
	            overlay: tTrees({fx:1}).concat(tib(1,11,3,15)).concat(tib(14,16,17,17)),
	            gridWidth:31, gridHeight:31, team:'nod',
	            viewport:{x:8,y:264},
	            objective:'Destroy the GDI harvesting operation\nand its garrison.',
	            briefing:[
	                'Every crystal GDI pulls from this soil is a theft',
	                'from the Brotherhood, Brother Commander.',
	                '',
	                'Their harvesting camp sits west of the marshes,',
	                'and a garrison base watches from the eastern hills.',
	                '',
	                'The Temple has authorized ROCKET SQUADS and the',
	                'ADVANCED POWER PLANT for your operation.',
	                '',
	                'Take back the tithe. Take it back in fire.',
	                '',
	                'OBJECTIVE: Destroy both GDI camps entirely.'
	            ],
	            debrief:[
	                'The fields are ours, and GDI pays for this war',
	                'with empty pockets.',
	                '',
	                'Their response will come through the comm relays',
	                'in the old fortress sector. Sarran wants those',
	                'relays off the air before the fleet answers.'
	            ],
	            build:NOD_BUILD_2,
	            items: ALL_ITEMS,
	            ai:{credits:1800,income:5,waveDelay:70,waveInterval:75,maxForce:6,
	                infantry:['minigunner','grenadier'],vehicles:['jeep','light-tank']},
	            setup:{
	                buildings:[
	                    {name:'refinery',team:'gdi',x:2,y:8},
	                    {name:'tiberium-silo',team:'gdi',x:2,y:12},
	                    {name:'construction-yard',team:'gdi',x:27,y:14},
	                    {name:'power-plant',team:'gdi',x:24,y:14},
	                    {name:'barracks',team:'gdi',x:24,y:19},
	                    {name:'weapons-factory',team:'gdi',x:27,y:18}
	                ],
	                turrets:[
	                    {name:'guard-tower',x:5,y:9,team:'gdi'},
	                    {name:'guard-tower',x:1,y:11,team:'gdi'},
	                    {name:'guard-tower',x:22,y:13,team:'gdi'},
	                    {name:'guard-tower',x:21,y:25,team:'gdi'},
	                    {name:'guard-tower',x:19,y:23,team:'gdi'},
	                    {name:'guard-tower',x:25,y:17,team:'gdi'}
	                ],
	                units:[
	                    {name:'jeep',x:25,y:7,team:'gdi',orders:{type:'patrol',from:{x:21,y:24},to:{x:18,y:8}}},
	                    {name:'jeep',x:28,y:20,team:'gdi',orders:{type:'patrol',from:{x:28,y:5},to:{x:24,y:20}}},
	                    {name:'light-tank',x:13,y:12,team:'gdi',orders:{type:'patrol',from:{x:13,y:12},to:{x:8,y:2}}},
	                    {name:'mcv',x:6.5,y:23.5,moveDirection:0,orders:{type:'move',to:{x:7,y:21}}},
	                    {name:'buggy',x:5,y:26,moveDirection:0,orders:{type:'move',to:{x:5,y:23}}},
	                    {name:'buggy',x:8,y:26,moveDirection:0,orders:{type:'move',to:{x:8,y:23}}},
	                    {name:'light-tank',x:10,y:24,moveDirection:0,orders:{type:'move',to:{x:10,y:22}}}
	                ],
	                infantry:[
	                    {name:'minigunner',x:25,y:22,team:'gdi',orders:{type:'guard'}},
	                    {name:'minigunner',x:26,y:22,team:'gdi',orders:{type:'guard'}},
	                    {name:'grenadier',x:3,y:10,team:'gdi',orders:{type:'guard'}},
	                    {name:'minigunner',x:4,y:25,orders:{type:'move',to:{x:4,y:23}}},
	                    {name:'minigunner',x:9,y:25,orders:{type:'move',to:{x:9,y:23}}}
	                ]
	            }
	        },
	        "nod3" :{
	            mapUrl: 'maps/gdi/map04.jpeg',
	            title:'SILENCE THE EYES',
	            startingCash:4000,
	            terrain : tRects({fx:1,fy:1}),
	            overlay: tTrees({fx:1,fy:1}).concat(tib(1,15,3,19)).concat(tib(14,13,17,14)),
	            gridWidth:31, gridHeight:31, team:'nod',
	            viewport:{x:8,y:0},
	            objective:'Destroy the GDI communications sector.\nLeave nothing broadcasting.',
	            briefing:[
	                'The eyes of GDI never blink, Brother Commander.',
	                'So we will close them ourselves.',
	                '',
	                'Their communications sector in the southeast relays',
	                'convoy intel and fleet coordinates to Gibraltar.',
	                'Medium armor patrols its perimeter.',
	                '',
	                'The Temple releases the FLAME TANK and the GUN',
	                'TURRET to your arsenal.',
	                '',
	                'Burn the relays. Silence the eyes.',
	                '',
	                'OBJECTIVE: Destroy every GDI structure and unit.'
	            ],
	            debrief:[
	                'Static, Brother. Beautiful static on every GDI',
	                'frequency from here to Malta.',
	                '',
	                'Only their western garrison fortress still stands',
	                'between the Brotherhood and the whole peninsula.',
	                'They have a Mammoth. We have conviction.'
	            ],
	            build:NOD_BUILD_3,
	            items: ALL_ITEMS,
	            ai:{credits:3000,income:7,waveDelay:60,waveInterval:65,maxForce:9,
	                infantry:['minigunner','grenadier','rocket-soldier'],
	                vehicles:['jeep','light-tank','medium-tank']},
	            setup:{
	                buildings:[
	                    {name:'construction-yard',team:'gdi',x:27,y:15},
	                    {name:'power-plant',team:'gdi',x:24,y:15},
	                    {name:'advanced-power-plant',team:'gdi',x:24,y:12},
	                    {name:'barracks',team:'gdi',x:24,y:9},
	                    {name:'weapons-factory',team:'gdi',x:27,y:21},
	                    {name:'refinery',team:'gdi',x:24,y:18},
	                    {name:'tiberium-silo',team:'gdi',x:25,y:24}
	                ],
	                turrets:[
	                    {name:'guard-tower',x:14,y:5,team:'gdi'},
	                    {name:'guard-tower',x:17,y:4,team:'gdi'},
	                    {name:'guard-tower',x:19,y:7,team:'gdi'},
	                    {name:'guard-tower',x:22,y:11,team:'gdi'},
	                    {name:'guard-tower',x:23,y:16,team:'gdi'},
	                    {name:'guard-tower',x:25,y:21,team:'gdi'},
	                    {name:'guard-tower',x:19,y:17,team:'gdi'}
	                ],
	                units:[
	                    {name:'medium-tank',x:16,y:12,team:'gdi',orders:{type:'patrol',from:{x:16,y:12},to:{x:10,y:20}}},
	                    {name:'jeep',x:18,y:20,team:'gdi',orders:{type:'patrol',from:{x:18,y:20},to:{x:15,y:25}}},
	                    {name:'jeep',x:12,y:26,team:'gdi',orders:{type:'patrol',from:{x:12,y:26},to:{x:26,y:26}}},
	                    {name:'medium-tank',x:23,y:20,team:'gdi',orders:{type:'guard'}},
	                    {name:'mcv',x:6.5,y:6.5,moveDirection:16,orders:{type:'move',to:{x:6,y:9}}},
	                    {name:'buggy',x:4,y:7,moveDirection:16,orders:{type:'move',to:{x:4,y:10}}},
	                    {name:'buggy',x:9,y:7,moveDirection:16,orders:{type:'move',to:{x:9,y:10}}},
	                    {name:'light-tank',x:11,y:6,moveDirection:16,orders:{type:'move',to:{x:11,y:9}}}
	                ],
	                infantry:[
	                    {name:'rocket-soldier',x:25,y:11,team:'gdi',orders:{type:'guard'}},
	                    {name:'rocket-soldier',x:23,y:19,team:'gdi',orders:{type:'guard'}},
	                    {name:'minigunner',x:26,y:11,team:'gdi',orders:{type:'guard'}},
	                    {name:'grenadier',x:21,y:24,team:'gdi',orders:{type:'guard'}},
	                    {name:'minigunner',x:2,y:8,orders:{type:'move',to:{x:3,y:10}}},
	                    {name:'rocket-soldier',x:3,y:8,orders:{type:'move',to:{x:2,y:10}}}
	                ]
	            }
	        },
	        "nod4" :{
	            mapUrl: 'maps/gdi/map01.jpeg',
	            title:'ASHES OF THE LION',
	            airstrike:true,
	            startingCash:4500,
	            terrain : tRects({}),
	            overlay: tTrees({}).concat(tib(27,11,29,15)).concat(tib(13,16,16,17)),
	            gridWidth:31, gridHeight:31, team:'nod',
	            viewport:{x:96,y:264},
	            objective:'Break the GDI garrison fortress\nin the western valley.',
	            briefing:[
	                'The lion sleeps behind stone, Brother Commander.',
	                '',
	                'GDI\'s garrison fortress holds the western valley:',
	                'tower lines on every approach, medium armor on',
	                'patrol, and an X-66 Mammoth behind the wire.',
	                '',
	                'The Temple releases the APC to carry your faithful',
	                'through the fire.',
	                '',
	                'Their walls are thick. Your faith is thicker.',
	                '',
	                'OBJECTIVE: Leave the fortress in ashes.'
	            ],
	            debrief:[
	                'The fortress burns, and the valley wind carries',
	                'the ash to the sea.',
	                '',
	                'One stronghold remains: the GDI expeditionary',
	                'headquarters on the northern cape. When it falls,',
	                'Sarpedon belongs to the Brotherhood.'
	            ],
	            build:NOD_BUILD_4,
	            items: ALL_ITEMS,
	            ai:{credits:4200,income:9,waveDelay:50,waveInterval:60,maxForce:12,
	                infantry:['minigunner','grenadier','rocket-soldier'],
	                vehicles:['medium-tank','jeep','light-tank']},
	            setup:{
	                buildings:[
	                    {name:'construction-yard',team:'gdi',x:1,y:14},
	                    {name:'power-plant',team:'gdi',x:5,y:14},
	                    {name:'barracks',team:'gdi',x:1,y:17},
	                    {name:'weapons-factory',team:'gdi',x:4,y:19},
	                    {name:'refinery',team:'gdi',x:26,y:8},
	                    {name:'tiberium-silo',team:'gdi',x:24,y:9}
	                ],
	                turrets:[
	                    {name:'guard-tower',x:8,y:6,team:'gdi'},
	                    {name:'guard-tower',x:9,y:3,team:'gdi'},
	                    {name:'guard-tower',x:7,y:5,team:'gdi'},
	                    {name:'guard-tower',x:8,y:2,team:'gdi'},
	                    {name:'guard-tower',x:16,y:25,team:'gdi'},
	                    {name:'guard-tower',x:13,y:26,team:'gdi'},
	                    {name:'guard-tower',x:11,y:23,team:'gdi'},
	                    {name:'guard-tower',x:10,y:24,team:'gdi'},
	                    {name:'guard-tower',x:9,y:25,team:'gdi'}
	                ],
	                units:[
	                    {name:'mammoth-tank',x:3,y:22,team:'gdi',orders:{type:'guard'}},
	                    {name:'medium-tank',x:5,y:6,team:'gdi',orders:{type:'patrol',from:{x:9,y:24},to:{x:12,y:8}}},
	                    {name:'medium-tank',x:2,y:20,team:'gdi',orders:{type:'patrol',from:{x:2,y:5},to:{x:6,y:20}}},
	                    {name:'jeep',x:5,y:10,team:'gdi',orders:{type:'patrol',from:{x:17,y:12},to:{x:22,y:2}}},
	                    {name:'jeep',x:4,y:23,team:'gdi',orders:{type:'patrol',from:{x:4,y:23},to:{x:22,y:25}}},
	                    {name:'mcv',x:23.5,y:23.5,moveDirection:0,orders:{type:'move',to:{x:23,y:21}}},
	                    {name:'flame-tank',x:23,y:26,moveDirection:0,orders:{type:'move',to:{x:22,y:23}}},
	                    {name:'flame-tank',x:24,y:26,moveDirection:0,orders:{type:'move',to:{x:24,y:23}}},
	                    {name:'buggy',x:22,y:26,moveDirection:0,orders:{type:'move',to:{x:21,y:23}}},
	                    {name:'apc',x:25,y:26,moveDirection:0,orders:{type:'move',to:{x:25,y:23}}}
	                ],
	                infantry:[
	                    {name:'minigunner',x:6,y:22,team:'gdi',orders:{type:'guard'}},
	                    {name:'minigunner',x:5,y:22,team:'gdi',orders:{type:'guard'}},
	                    {name:'rocket-soldier',x:2,y:16,team:'gdi',orders:{type:'guard'}},
	                    {name:'rocket-soldier',x:26,y:7,team:'gdi',orders:{type:'guard'}}
	                ],
	                ships:[
	                    {team:'gdi',x:8,y:28.5,waypoints:[{x:4,y:28.5},{x:20,y:28.5}]}
	                ]
	            }
	        },
	        "nod5" :{
	            mapUrl: 'maps/gdi/map06.jpeg',
	            title:'BURN THE DAWN',
	            airstrike:true,
	            startingCash:5500,
	            terrain : tRects({t:1,fx:1}),
	            overlay: tTrees({t:1,fx:1}).concat(tib(12,17,15,19)).concat(tib(27,14,29,16)),
	            gridWidth:31, gridHeight:31, team:'nod',
	            viewport:{x:16,y:264},
	            objective:'Erase the GDI expeditionary HQ.\nSarpedon belongs to the Brotherhood.',
	            briefing:[
	                'This is the dawn they promised the region, Brother',
	                'Commander. You will put it out.',
	                '',
	                'The GDI expeditionary headquarters holds the',
	                'northern cape behind tower lines, medium armor',
	                'and two Mammoths. It is the last light they have.',
	                '',
	                'Every weapon of the Brotherhood is yours. The',
	                'Colonel himself is watching.',
	                '',
	                'Peace through power. Burn the dawn.',
	                '',
	                'OBJECTIVE: Destroy the GDI headquarters. All of it.'
	            ],
	            debrief:[
	                'The cape is dark, and the peninsula answers to',
	                'the scorpion tail.',
	                '',
	                'But GDI answers too: a counter-landing on the',
	                'western shore, dug in behind tower lines and',
	                'shielded by an orbital ion weapon.',
	                '',
	                'The Temple has one more gift for you, Brother.'
	            ],
	            build:NOD_BUILD_5,
	            superweapon:'nuke',
	            items: ALL_ITEMS,
	            ai:{credits:5500,income:11,waveDelay:45,waveInterval:50,maxForce:15,
	                infantry:['minigunner','grenadier','rocket-soldier'],
	                vehicles:['medium-tank','mammoth-tank','jeep','light-tank']},
	            setup:{
	                buildings:[
	                    {name:'construction-yard',team:'gdi',x:26,y:3},
	                    {name:'power-plant',team:'gdi',x:23,y:3},
	                    {name:'advanced-power-plant',team:'gdi',x:26,y:6},
	                    {name:'barracks',team:'gdi',x:29,y:6},
	                    {name:'weapons-factory',team:'gdi',x:26,y:8},
	                    {name:'refinery',team:'gdi',x:20,y:3},
	                    {name:'tiberium-silo',team:'gdi',x:29,y:9}
	                ],
	                turrets:[
	                    {name:'guard-tower',x:19,y:5,team:'gdi'},
	                    {name:'guard-tower',x:24,y:10,team:'gdi'},
	                    {name:'guard-tower',x:27,y:11,team:'gdi'},
	                    {name:'guard-tower',x:21,y:6,team:'gdi'},
	                    {name:'guard-tower',x:18,y:3,team:'gdi'},
	                    {name:'guard-tower',x:29,y:11,team:'gdi'}
	                ],
	                units:[
	                    {name:'mammoth-tank',x:25,y:12,team:'gdi',orders:{type:'guard'}},
	                    {name:'mammoth-tank',x:22,y:12,team:'gdi',orders:{type:'guard'}},
	                    {name:'medium-tank',x:16,y:15,team:'gdi',orders:{type:'patrol',from:{x:16,y:15},to:{x:12,y:21}}},
	                    {name:'medium-tank',x:24,y:20,team:'gdi',orders:{type:'patrol',from:{x:24,y:20},to:{x:12,y:23}}},
	                    {name:'jeep',x:10,y:20,team:'gdi',orders:{type:'patrol',from:{x:10,y:20},to:{x:20,y:26}}},
	                    {name:'jeep',x:17,y:12,team:'gdi',orders:{type:'patrol',from:{x:17,y:12},to:{x:26,y:17}}},
	                    {name:'mcv',x:14,y:25,moveDirection:16,orders:{type:'move',to:{x:14,y:23}}},
	                    {name:'flame-tank',x:12,y:24,moveDirection:16,orders:{type:'move',to:{x:12,y:22}}},
	                    {name:'flame-tank',x:16,y:24,moveDirection:16,orders:{type:'move',to:{x:16,y:22}}},
	                    {name:'buggy',x:11,y:26,moveDirection:16,orders:{type:'move',to:{x:11,y:24}}},
	                    {name:'apc',x:17,y:25,moveDirection:16,orders:{type:'move',to:{x:18,y:23}}}
	                ],
	                infantry:[
	                    {name:'rocket-soldier',x:26,y:12,team:'gdi',orders:{type:'guard'}},
	                    {name:'rocket-soldier',x:20,y:11,team:'gdi',orders:{type:'guard'}},
	                    {name:'minigunner',x:28,y:11,team:'gdi',orders:{type:'guard'}},
	                    {name:'minigunner',x:19,y:6,team:'gdi',orders:{type:'guard'}},
	                    {name:'rocket-soldier',x:13,y:26,orders:{type:'move',to:{x:13,y:24}}},
	                    {name:'minigunner',x:15,y:26,orders:{type:'move',to:{x:15,y:24}}}
	                ]
	            }
	        }
	    ,
	        "gdi6" :{
	            mapUrl: 'maps/gdi/map06.jpeg',
	            title:'ZERO HOUR',
	            airstrike:true,
	            startingCash:6500,
	            terrain : tRects({t:1,fx:1}),
	            overlay: tTrees({t:1,fx:1}).concat(tib(12,17,15,19)).concat(tib(27,14,29,16)),
	            gridWidth:31, gridHeight:31, team:'gdi',
	            viewport:{x:16,y:264},
	            objective:'Destroy the silo complex before\nthe countdown ends. Expect nuclear fire.',
	            superweapon:'ion',
	            aiSuper:{type:'nuke', first:130, interval:160},
	            briefing:[
	                'ZERO HOUR, Commander.',
	                '',
	                'The silo complex on the northern cape is fueled',
	                'and counting. Obelisk lasers ring the launch site,',
	                'and their warheads WILL fly - at you, repeatedly -',
	                'until the complex is rubble.',
	                '',
	                'The ION CANNON uplink is authorized: build an',
	                'Advanced Power Plant and let it charge. Their',
	                'own uplink powers the silo - kill their Advanced',
	                'Power Plant to ground their missiles.',
	                '',
	                'OBJECTIVE: Erase the complex. Beat the clock.'
	            ],
	            debrief:[
	                'The silo is a crater and the warheads are slag.',
	                '',
	                'But the Colonel\'s guard did not die there: their',
	                'column fled seaward, to a fortified harbor at the',
	                'peninsula\'s tip where Sarran\'s flotilla waits.',
	                '',
	                'One last door, Commander.'
	            ],
	            build:GDI_BUILD_4,
	            items: ALL_ITEMS,
	            ai:{credits:6500,income:12,waveDelay:45,waveInterval:50,maxForce:16,
	                infantry:['minigunner','rocket-soldier'],
	                vehicles:['light-tank','flame-tank','buggy','mammoth-tank']},
	            setup:{
	                buildings:[
	                    {name:'construction-yard',team:'nod',x:26,y:3},
	                    {name:'power-plant',team:'nod',x:23,y:3},
	                    {name:'advanced-power-plant',team:'nod',x:26,y:6},
	                    {name:'hand-of-nod',team:'nod',x:29,y:6},
	                    {name:'weapons-factory',team:'nod',x:26,y:8},
	                    {name:'refinery',team:'nod',x:20,y:3},
	                    {name:'tiberium-silo',team:'nod',x:29,y:9},
	                    {name:'tiberium-silo',team:'nod',x:18,y:4}
	                ],
	                turrets:[
	                    {name:'obelisk',x:21,y:6,team:'nod'},
	                    {name:'obelisk',x:24,y:10,team:'nod'},
	                    {name:'obelisk',x:27,y:11,team:'nod'},
	                    {name:'obelisk',x:18,y:3,team:'nod'},
	                    {name:'gun-turret',x:19,y:5,turretDirection:16,team:'nod'},
	                    {name:'gun-turret',x:29,y:11,turretDirection:16,team:'nod'},
	                    {name:'gun-turret',x:22,y:2,turretDirection:16,team:'nod'},
	                    {name:'gun-turret',x:16,y:3,turretDirection:16,team:'nod'}
	                ],
	                units:[
	                    {name:'flame-tank',x:25,y:12,team:'nod',orders:{type:'guard'}},
	                    {name:'flame-tank',x:22,y:12,team:'nod',orders:{type:'guard'}},
	                    {name:'buggy',x:24,y:20,team:'nod',orders:{type:'patrol',from:{x:24,y:20},to:{x:12,y:22}}},
	                    {name:'buggy',x:10,y:20,team:'nod',orders:{type:'patrol',from:{x:10,y:20},to:{x:20,y:26}}},
	                    {name:'light-tank',x:16,y:15,team:'nod',orders:{type:'patrol',from:{x:16,y:15},to:{x:12,y:21}}},
	                    {name:'light-tank',x:17,y:12,team:'nod',orders:{type:'patrol',from:{x:17,y:12},to:{x:26,y:17}}},
	                    {name:'mcv',x:14,y:25,moveDirection:16,orders:{type:'move',to:{x:14,y:23}}},
	                    {name:'mammoth-tank',x:12,y:24,moveDirection:16,orders:{type:'move',to:{x:12,y:22}}},
	                    {name:'medium-tank',x:16,y:24,moveDirection:16,orders:{type:'move',to:{x:16,y:22}}},
	                    {name:'jeep',x:11,y:26,moveDirection:16,orders:{type:'move',to:{x:11,y:24}}},
	                    {name:'apc',x:17,y:25,moveDirection:16,orders:{type:'move',to:{x:18,y:23}}}
	                ],
	                infantry:[
	                    {name:'rocket-soldier',x:26,y:12,team:'nod',orders:{type:'guard'}},
	                    {name:'rocket-soldier',x:20,y:11,team:'nod',orders:{type:'guard'}},
	                    {name:'minigunner',x:28,y:11,team:'nod',orders:{type:'guard'}},
	                    {name:'minigunner',x:19,y:6,team:'nod',orders:{type:'guard'}},
	                    {name:'minigunner',x:13,y:26,orders:{type:'move',to:{x:13,y:24}}},
	                    {name:'minigunner',x:15,y:26,orders:{type:'move',to:{x:15,y:24}}}
	                ]
	            }
	        },
	        "nod6" :{
	            mapUrl: 'maps/gdi/map05.jpeg',
	            title:'DIVINE FIRE',
	            airstrike:true,
	            startingCash:6000,
	            terrain : tRects({t:1,fy:1}),
	            overlay: tTrees({t:1,fy:1}).concat(tib(11,1,15,3)).concat(tib(16,14,17,17)),
	            gridWidth:31, gridHeight:31, team:'nod',
	            viewport:{x:0,y:0},
	            objective:'Annihilate the GDI beachhead.\nKill their uplink to blind the ion cannon.',
	            superweapon:'nuke',
	            aiSuper:{type:'ion', first:100, interval:130},
	            briefing:[
	                'They came back with fire from heaven, Brother',
	                'Commander.',
	                '',
	                'A GDI counter-landing holds the western cove:',
	                'Mammoth armor behind tower lines, and an orbital',
	                'ION CANNON that will burn your faithful from a',
	                'clear sky - until its uplink dies. Their Advanced',
	                'Power Plant feeds it. Kill it first.',
	                '',
	                'The Temple grants you DIVINE FIRE: a nuclear',
	                'missile, and the OBELISK OF LIGHT to guard your',
	                'walls. Charge it with your own Advanced Power.',
	                '',
	                'OBJECTIVE: Annihilate the beachhead. All of it.'
	            ],
	            debrief:[
	                'The beachhead is glass, and the sea is quiet.',
	                '',
	                'Almost. GDI\'s evacuation flotilla still gathers',
	                'off the southern shore, loading everything they',
	                'looted from Sarpedon onto gunboat escort.',
	                '',
	                'Drown it, Brother, and the war is over.'
	            ],
	            build:NOD_BUILD_5,
	            items: ALL_ITEMS,
	            ai:{credits:6500,income:12,waveDelay:45,waveInterval:50,maxForce:16,
	                infantry:['minigunner','grenadier','rocket-soldier'],
	                vehicles:['medium-tank','mammoth-tank','jeep']},
	            setup:{
	                buildings:[
	                    {name:'construction-yard',team:'gdi',x:2,y:24},
	                    {name:'power-plant',team:'gdi',x:6,y:24},
	                    {name:'advanced-power-plant',team:'gdi',x:12,y:26},
	                    {name:'barracks',team:'gdi',x:1,y:26},
	                    {name:'weapons-factory',team:'gdi',x:5,y:26},
	                    {name:'refinery',team:'gdi',x:1,y:20},
	                    {name:'tiberium-silo',team:'gdi',x:8,y:26}
	                ],
	                turrets:[
	                    {name:'guard-tower',x:9,y:24,team:'gdi'},
	                    {name:'guard-tower',x:4,y:22,team:'gdi'},
	                    {name:'guard-tower',x:1,y:18,team:'gdi'},
	                    {name:'guard-tower',x:10,y:26,team:'gdi'},
	                    {name:'guard-tower',x:12,y:24,team:'gdi'},
	                    {name:'guard-tower',x:3,y:17,team:'gdi'}
	                ],
	                units:[
	                    {name:'mammoth-tank',x:8,y:25,team:'gdi',orders:{type:'guard'}},
	                    {name:'mammoth-tank',x:3,y:19,team:'gdi',orders:{type:'guard'}},
	                    {name:'medium-tank',x:2,y:12,team:'gdi',orders:{type:'patrol',from:{x:2,y:12},to:{x:12,y:16}}},
	                    {name:'medium-tank',x:16,y:24,team:'gdi',orders:{type:'patrol',from:{x:16,y:24},to:{x:22,y:20}}},
	                    {name:'jeep',x:12,y:27,team:'gdi',orders:{type:'patrol',from:{x:12,y:27},to:{x:23,y:25}}},
	                    {name:'jeep',x:14,y:22,team:'gdi',orders:{type:'patrol',from:{x:14,y:22},to:{x:3,y:10}}},
	                    {name:'mcv',x:4,y:4,moveDirection:16,orders:{type:'move',to:{x:4,y:6}}},
	                    {name:'flame-tank',x:2,y:6,moveDirection:16,orders:{type:'move',to:{x:2,y:8}}},
	                    {name:'flame-tank',x:6,y:6,moveDirection:16,orders:{type:'move',to:{x:6,y:8}}},
	                    {name:'buggy',x:8,y:5,moveDirection:16,orders:{type:'move',to:{x:8,y:8}}},
	                    {name:'apc',x:10,y:4,moveDirection:16,orders:{type:'move',to:{x:10,y:7}}}
	                ],
	                infantry:[
	                    {name:'rocket-soldier',x:2,y:23,team:'gdi',orders:{type:'guard'}},
	                    {name:'rocket-soldier',x:5,y:25,team:'gdi',orders:{type:'guard'}},
	                    {name:'minigunner',x:3,y:26,team:'gdi',orders:{type:'guard'}},
	                    {name:'minigunner',x:10,y:27,team:'gdi',orders:{type:'guard'}},
	                    {name:'grenadier',x:12,y:22,team:'gdi',orders:{type:'guard'}},
	                    {name:'rocket-soldier',x:2,y:4,orders:{type:'move',to:{x:2,y:6}}},
	                    {name:'rocket-soldier',x:3,y:4,orders:{type:'move',to:{x:3,y:6}}}
	                ]
	            }
	        }
	    ,
	        "gdi7" :{
	            mapUrl: 'maps/gdi/map02.jpeg',
	            title:'LAST HARBOR',
	            airstrike:true,
	            startingCash:7000,
	            terrain : tRects({fx:1}),
	            overlay: tTrees({fx:1}).concat(tib(1,11,3,15)).concat(tib(14,16,17,17)),
	            gridWidth:31, gridHeight:31, team:'gdi',
	            viewport:{x:8,y:264},
	            objective:'Sink the flotilla, breach the harbor\nfortress, and finish this war.',
	            superweapon:'ion',
	            aiSuper:{type:'nuke', first:150, interval:170},
	            briefing:[
	                'The end of the road, Commander.',
	                '',
	                'Sarran\'s harbor fortress holds the eastern point:',
	                'obelisk batteries on the cliffs, his last armor',
	                'behind the walls, and gunboats working the bay.',
	                '',
	                'Our own gunboat squadron will duel them along',
	                'the shallows, and your ORCA wing is fueled for',
	                'strafing runs on your order.',
	                '',
	                'Break the harbor. End the war.',
	                '',
	                'OBJECTIVE: Destroy everything Nod. Everything.'
	            ],
	            debrief:[
	                'The harbor is silent and the flotilla is on the',
	                'seabed.',
	                '',
	                'Divers pulled a scorched silver mask from the',
	                'wreck of the flagship. The Colonel\'s body was',
	                'not with it.'
	            ],
	            build:GDI_BUILD_4,
	            items: ALL_ITEMS,
	            ai:{credits:7000,income:13,waveDelay:40,waveInterval:48,maxForce:17,
	                infantry:['minigunner','rocket-soldier'],
	                vehicles:['light-tank','flame-tank','buggy','mammoth-tank']},
	            setup:{
	                buildings:[
	                    {name:'construction-yard',team:'nod',x:27,y:14},
	                    {name:'power-plant',team:'nod',x:24,y:14},
	                    {name:'advanced-power-plant',team:'nod',x:27,y:12},
	                    {name:'hand-of-nod',team:'nod',x:24,y:19},
	                    {name:'weapons-factory',team:'nod',x:27,y:18},
	                    {name:'refinery',team:'nod',x:24,y:9},
	                    {name:'tiberium-silo',team:'nod',x:27,y:22}
	                ],
	                turrets:[
	                    {name:'obelisk',x:22,y:13,team:'nod'},
	                    {name:'obelisk',x:21,y:25,team:'nod'},
	                    {name:'obelisk',x:23,y:19,team:'nod'},
	                    {name:'gun-turret',x:22,y:6,turretDirection:16,team:'nod'},
	                    {name:'gun-turret',x:21,y:3,turretDirection:16,team:'nod'},
	                    {name:'gun-turret',x:19,y:23,turretDirection:12,team:'nod'},
	                    {name:'gun-turret',x:20,y:24,turretDirection:10,team:'nod'},
	                    {name:'gun-turret',x:17,y:26,turretDirection:8,team:'nod'}
	                ],
	                units:[
	                    {name:'light-tank',x:25,y:7,team:'nod',orders:{type:'patrol',from:{x:21,y:24},to:{x:18,y:8}}},
	                    {name:'flame-tank',x:25,y:17,team:'nod',orders:{type:'guard'}},
	                    {name:'flame-tank',x:26,y:23,team:'nod',orders:{type:'guard'}},
	                    {name:'buggy',x:25,y:10,team:'nod',orders:{type:'patrol',from:{x:13,y:12},to:{x:8,y:2}}},
	                    {name:'buggy',x:22,y:21,team:'nod',orders:{type:'patrol',from:{x:22,y:21},to:{x:8,y:25}}},
	                    {name:'mcv',x:6.5,y:23.5,moveDirection:0,orders:{type:'move',to:{x:7,y:21}}},
	                    {name:'mammoth-tank',x:6,y:26,moveDirection:0,orders:{type:'move',to:{x:5,y:23}}},
	                    {name:'medium-tank',x:7,y:26,moveDirection:0,orders:{type:'move',to:{x:8,y:23}}},
	                    {name:'medium-tank',x:9,y:25,moveDirection:0,orders:{type:'move',to:{x:10,y:23}}},
	                    {name:'jeep',x:4,y:25,moveDirection:0,orders:{type:'move',to:{x:6,y:24}}}
	                ],
	                infantry:[
	                    {name:'minigunner',x:25,y:22,team:'nod',orders:{type:'guard'}},
	                    {name:'rocket-soldier',x:24,y:23,team:'nod',orders:{type:'guard'}},
	                    {name:'rocket-soldier',x:23,y:12,team:'nod',orders:{type:'guard'}},
	                    {name:'minigunner',x:3,y:25,orders:{type:'move',to:{x:4,y:23}}},
	                    {name:'rocket-soldier',x:11,y:25,orders:{type:'move',to:{x:11,y:23}}}
	                ],
	                ships:[
	                    {x:5,y:28.5,waypoints:[{x:4,y:28.5},{x:26,y:28.5}]},
	                    {team:'nod',x:26,y:28.5,waypoints:[{x:27,y:28.5},{x:6,y:28.5}]}
	                ]
	            }
	        },
	        "nod7" :{
	            mapUrl: 'maps/gdi/map01.jpeg',
	            title:'RED TIDE',
	            airstrike:true,
	            startingCash:7000,
	            terrain : tRects({}),
	            overlay: tTrees({}).concat(tib(27,11,29,15)).concat(tib(13,16,16,17)),
	            gridWidth:31, gridHeight:31, team:'nod',
	            viewport:{x:96,y:264},
	            objective:'Drown the evacuation. No boat leaves\nSarpedon under a GDI flag.',
	            superweapon:'nuke',
	            aiSuper:{type:'ion', first:120, interval:150},
	            briefing:[
	                'They are running, Brother Commander.',
	                '',
	                'GDI\'s evacuation flotilla loads at the southern',
	                'beach under gunboat escort, while their rear',
	                'guard holds the western fortress with Mammoth',
	                'armor and the ion cannon watches from orbit.',
	                '',
	                'Your APACHE wing is armed for strafing runs,',
	                'and the Temple\'s missile is fueled.',
	                '',
	                'Let none of them reach open water.',
	                '',
	                'OBJECTIVE: Destroy the rear guard and the escort.'
	            ],
	            debrief:[
	                'The tide came in red, Brother.',
	                '',
	                'The escort is sunk, the rear guard is ash, and',
	                'the last GDI boots on Sarpedon are underwater.'
	            ],
	            build:NOD_BUILD_5,
	            items: ALL_ITEMS,
	            ai:{credits:7000,income:13,waveDelay:40,waveInterval:48,maxForce:17,
	                infantry:['minigunner','grenadier','rocket-soldier'],
	                vehicles:['medium-tank','mammoth-tank','jeep']},
	            setup:{
	                buildings:[
	                    {name:'construction-yard',team:'gdi',x:1,y:14},
	                    {name:'power-plant',team:'gdi',x:5,y:14},
	                    {name:'advanced-power-plant',team:'gdi',x:1,y:17},
	                    {name:'barracks',team:'gdi',x:5,y:19},
	                    {name:'weapons-factory',team:'gdi',x:4,y:21},
	                    {name:'refinery',team:'gdi',x:26,y:8},
	                    {name:'barracks',team:'gdi',x:14,y:24},
	                    {name:'tiberium-silo',team:'gdi',x:24,y:9}
	                ],
	                turrets:[
	                    {name:'guard-tower',x:8,y:6,team:'gdi'},
	                    {name:'guard-tower',x:9,y:3,team:'gdi'},
	                    {name:'guard-tower',x:7,y:5,team:'gdi'},
	                    {name:'guard-tower',x:16,y:25,team:'gdi'},
	                    {name:'guard-tower',x:13,y:26,team:'gdi'},
	                    {name:'guard-tower',x:11,y:23,team:'gdi'},
	                    {name:'guard-tower',x:10,y:24,team:'gdi'},
	                    {name:'guard-tower',x:17,y:23,team:'gdi'},
	                    {name:'guard-tower',x:26,y:11,team:'gdi'}
	                ],
	                units:[
	                    {name:'mammoth-tank',x:3,y:22,team:'gdi',orders:{type:'guard'}},
	                    {name:'mammoth-tank',x:15,y:23,team:'gdi',orders:{type:'guard'}},
	                    {name:'medium-tank',x:5,y:6,team:'gdi',orders:{type:'patrol',from:{x:9,y:24},to:{x:12,y:8}}},
	                    {name:'medium-tank',x:2,y:20,team:'gdi',orders:{type:'patrol',from:{x:2,y:5},to:{x:6,y:20}}},
	                    {name:'jeep',x:5,y:10,team:'gdi',orders:{type:'patrol',from:{x:17,y:12},to:{x:22,y:2}}},
	                    {name:'jeep',x:18,y:24,team:'gdi',orders:{type:'patrol',from:{x:18,y:24},to:{x:22,y:25}}},
	                    {name:'mcv',x:23.5,y:12,moveDirection:16,orders:{type:'move',to:{x:21,y:9}}},
	                    {name:'flame-tank',x:22,y:14,moveDirection:16,orders:{type:'move',to:{x:20,y:11}}},
	                    {name:'flame-tank',x:25,y:14,moveDirection:16,orders:{type:'move',to:{x:23,y:12}}},
	                    {name:'buggy',x:21,y:16,moveDirection:16,orders:{type:'move',to:{x:19,y:13}}},
	                    {name:'apc',x:24,y:16,moveDirection:16,orders:{type:'move',to:{x:22,y:14}}}
	                ],
	                infantry:[
	                    {name:'minigunner',x:6,y:22,team:'gdi',orders:{type:'guard'}},
	                    {name:'rocket-soldier',x:2,y:16,team:'gdi',orders:{type:'guard'}},
	                    {name:'rocket-soldier',x:18,y:21,team:'gdi',orders:{type:'guard'}},
	                    {name:'minigunner',x:18,y:22,team:'gdi',orders:{type:'guard'}},
	                    {name:'rocket-soldier',x:20,y:15,orders:{type:'move',to:{x:20,y:13}}},
	                    {name:'minigunner',x:26,y:15,orders:{type:'move',to:{x:24,y:13}}}
	                ],
	                ships:[
	                    {team:'gdi',x:6,y:28.5,waypoints:[{x:4,y:28.5},{x:26,y:28.5}]},
	                    {team:'gdi',x:22,y:28.5,waypoints:[{x:27,y:28.5},{x:5,y:28.5}]}
	                ]
	            }
	        }
	    },
	    preloadImage:preloadImage,
	    loaded:true,
	    preloadCount:0,
	    loadedCount:0,
	    load : function(id){
	        var level = {};
	        level.id = id;
	        level.mapImage = this.preloadImage(this.levelDetails[id].mapUrl);
	        var details = this.levelDetails[id];
	        for (item in details.items){
	            if(item=="vehicles"){
	                for (var i = details.items[item].length - 1; i >= 0; i--){
	                    vehicles.load(this.levelDetails[id].items[item][i]);
	                };
	            }
	            if(item=="buildings"){
	                for (var i = details.items[item].length - 1; i >= 0; i--){
	                    buildings.load(details.items[item][i]);
	                };
	            }
	            if(item=="infantry"){
	                for (var i = details.items[item].length - 1; i >= 0; i--){
	                    infantry.load(details.items[item][i]);
	                };
	            }
	            if(item=="turrets"){
	                for (var i = details.items[item].length - 1; i >= 0; i--){
	                    turrets.load(details.items[item][i]);
	                };
	            }            
	        }
	        
	        var obstructionGrid = new Array();
	        var mapGrid = new Array();
	        for (var y=0; y < details.gridHeight; y++) {
	            obstructionGrid[y] = new Array();
	            mapGrid[y] = new Array();
	            for (var x=0; x < details.gridWidth; x++) {
	               obstructionGrid[y][x] = 0;
	            };
	        };
	        for (var i = details.terrain.length - 1; i >= 0; i--){
	            var terrain = details.terrain[i];
	            for (var x = terrain.x1;x<=terrain.x2;x++){
	                for(var y = terrain.y1;y <= terrain.y2;y++){
	                    if (obstructionGrid[y] !== undefined && obstructionGrid[y][x] !== undefined){
	                        obstructionGrid[y][x] = 1;
	                        mapGrid[y][x] = terrain.type;
	                    }
	                }
	            }
	        };
	        
	        var overlayArray = [];
	        for (var i = details.overlay.length - 1; i >= 0; i--){
	            overlayArray.push(overlay.add(details.overlay[i]))
	        };
	        
	        level.mapGrid = mapGrid;
	        level.obstructionGrid = obstructionGrid;
	        level.overlay = overlayArray;
	        level.build = details.build;
	        level.details = details;
	        
	        sidebar.cash = details.startingCash;
	        level.team = details.team;
	        return level;
	    }   
	};
	
	// ================= ACT II OPERATIONS (missions 8-20) =================
	var OPS = [
	    {id:"gdi8", faction:"gdi", map:1, side:0, t:"EMBER PATROL", tier:1, navy:0, amb:null, obj:"Burn out the splinter cell camp.\nProtect the reconstruction.",
	     br:["The war ended, Commander. Nobody told the embers.", "Splinter cells of the old Brotherhood are raiding aid", "convoys on the western shore road. Their camp is small,", "angry, and growing.", "Stamp it out before it becomes a fire.", "", "OBJECTIVE: Destroy the splinter camp."],
	     db:["The camp is out. The convoys roll again.", "But prisoners speak of a name: VASSKA - an ex-Black", "Hand colonel selling protection to every cell on the coast."]},
	    {id:"gdi9", faction:"gdi", map:2, side:0, t:"BROKEN CROWN", tier:1, navy:0, amb:null, obj:"Evict Vasska's garrison from the\nold northern outpost.",
	     br:["Vasska moved fast. His militia seized an abandoned", "Nod outpost in the northern hills and hoisted a crown", "painted over the scorpion tail.", "He is a warlord now, Commander. Warlords collect", "tribute, and tribute buys tanks.", "", "OBJECTIVE: Level the outpost. Break the crown."],
	     db:["The crown is broken - but the treasury escaped.", "Vasska's money moves by sea, through a smuggler", "harbor on the old salt road."]},
	    {id:"gdi10", faction:"gdi", map:0, side:0, t:"SALT ROAD", tier:2, navy:1, amb:null, obj:"Destroy the smuggler harbor and\nits gunboat escort.",
	     br:["Every crate of stolen tiberium leaves through one", "harbor on the salt road, under a hired gunboat's guns.", "Sink the trade, Commander. Poverty has ended more", "warlords than artillery ever has.", "", "OBJECTIVE: Destroy the harbor operation and escort."],
	     db:["The salt road is closed and the gunboat is a reef.", "Vasska is spending his last reserves on something", "in the meteor scar east of the ridge."]},
	    {id:"gdi11", faction:"gdi", map:3, side:0, t:"GLASS FIELDS", tier:2, navy:0, amb:"dusk", obj:"Clear the dig site in the\nmeteor scar.",
	     br:["A tiberium meteor came down in the plains two months", "ago. The scar glows at dusk - and Vasska's diggers are", "hauling raw crystal out of it around the clock.", "That much tiberium buys an army. Take the dig site", "off the map.", "", "OBJECTIVE: Destroy the dig operation. All of it."],
	     db:["The glass fields are quiet again.", "Vasska has stopped pretending: his banner now flies", "over a fortress in the hollow of the western ridge."]},
	    {id:"gdi12", faction:"gdi", map:1, side:1, t:"HOLLOW RIDGE", tier:2, navy:0, amb:"rain", obj:"Storm the ridge fortress\nthrough the weather.",
	     br:["The storm front is your cover, Commander.", "Vasska's fortress sits in the hollow of the ridge,", "watching every dry-weather approach. In this rain", "their sensors are half blind - and so are yours.", "Get in close. Hit hard.", "", "OBJECTIVE: Take the fortress apart in the storm."],
	     db:["The hollow is ours, and half of Vasska's officers", "surrendered in the mud.", "The rest fled east with the harvest convoys."]},
	    {id:"gdi13", faction:"gdi", map:4, side:0, t:"NIGHT HARVEST", tier:2, navy:0, amb:"night", obj:"Night raid: destroy the harvest\ncamp before first light.",
	     br:["They harvest at night now, to keep out of our optics.", "Vasska's last big camp works the eastern cape fields", "by floodlight, with the profits wired ahead to buy", "mercenary armor.", "You attack tonight, before the money clears.", "", "OBJECTIVE: Raze the night harvest camp."],
	     db:["The floodlights are out and the ledgers are ash.", "But the mercenaries were already paid, Commander -", "and their column is staging in the coastal plain."]},
	    {id:"gdi14", faction:"gdi", map:0, side:1, t:"IRON RAIN", tier:3, navy:2, amb:"rain", obj:"Destroy the mercenary armored\ncolumn at its staging ground.",
	     br:["Mercenary armor, bought with Vasska's tiberium:", "medium tanks, flame vehicles, and no flag but money.", "They stage in the coastal plain under a black storm.", "Your gunboats will duel theirs along the shallows.", "The ION CANNON uplink is authorized from this", "operation onward.", "", "OBJECTIVE: Break the column before it moves."],
	     db:["The iron rain fell, Commander - most of it ours.", "In the wreckage: transmitters tuned to a rebuilt", "signal net in the northern hills."]},
	    {id:"gdi15", faction:"gdi", map:2, side:1, t:"SIGNAL FIRE", tier:3, navy:0, amb:"dusk", obj:"Burn the rebuilt relay network\noff the hills.",
	     br:["The old Brotherhood comm net is alive again,", "whispering across the peninsula every dusk.", "Whoever rebuilt it is coordinating every cell,", "every warlord, every smuggler left on Sarpedon.", "Find the relays. Burn them.", "", "OBJECTIVE: Destroy the relay base and its guard."],
	     db:["Static, Commander - the good kind.", "The net's last message was an order, sent in the", "old Black Hand cipher: 'The forge lights tonight.'"]},
	    {id:"gdi16", faction:"gdi", map:3, side:1, t:"COLD FORGE", tier:3, navy:0, amb:null, obj:"Destroy the weapon works\nbefore production begins.",
	     br:["We found the forge: a weapons factory complex", "in the temple plain, tooled to rebuild obelisk", "emitters from salvaged crystal.", "If that production line starts, every warlord camp", "on the peninsula grows a laser fence.", "", "OBJECTIVE: Demolish the works. Nothing ships."],
	     db:["The forge is cold, and its master is on a boat.", "One question remains, Commander: who taught", "Vasska's engineers to build obelisks?"]},
	    {id:"gdi17", faction:"gdi", map:0, side:0, t:"SERPENT'S EGG", tier:3, navy:0, amb:"night", obj:"Destroy the hidden academy\nand its instructors.",
	     br:["The answer: instructors. Black Hand veterans,", "running a hidden academy in the western valley -", "training officers for a Brotherhood that officially", "does not exist.", "Class is dismissed, Commander. Tonight.", "", "OBJECTIVE: Destroy the academy compound."],
	     db:["The academy is rubble. In the commandant's vault:", "sealed orders signed with a single letter - K.", "The Brotherhood is not remembering. It is returning."]},
	    {id:"gdi18", faction:"gdi", map:4, side:1, t:"LAST LIGHT", tier:4, navy:0, amb:"dusk", obj:"Breach the obelisk wall on\nthe eastern cape.",
	     br:["They call it the light wall: an obelisk line across", "the eastern cape, built in six weeks by hands we", "thought we had defeated.", "Behind it, the reborn Black Hand gathers.", "Ion the towers, shell the gaps, and get through.", "", "OBJECTIVE: Breach the wall. Destroy the garrison."],
	     db:["The last light went out at 05:12, Commander.", "Beyond the wall, recon found the truth: a temple", "citadel, and a nuclear silo being fueled."]},
	    {id:"gdi19", faction:"gdi", map:1, side:0, t:"WHITE NOISE", tier:4, navy:0, amb:null, obj:"Destroy the jamming citadel.\nExpect nuclear response.",
	     br:["Their citadel jams every GDI frequency on the", "peninsula - white noise from horizon to horizon.", "Under that blanket, their silo counts down.", "Kill their uplink to ground the missiles, and", "take the citadel apart stone by stone.", "", "OBJECTIVE: Destroy the citadel. Beat the static."],
	     db:["Clear skies on every channel.", "One target remains, Commander. The temple where", "this began - and where it ends. At dawn."]},
	    {id:"gdi20", faction:"gdi", map:5, side:0, t:"SILENT DAWN", tier:4, navy:2, amb:"night", obj:"End it. Erase the temple\nfortress of the reborn Hand.",
	     br:["This is the operation the whole war was named for.", "The reborn Black Hand holds a temple fortress on", "the serpent cove: obelisk rings, nuclear fire,", "gunboats in the dark water.", "You attack in the last hour of night. By sunrise,", "Sarpedon is finished with war - one way or the other.", "", "OBJECTIVE: Total destruction. Silence at dawn."],
	     db:["The sun came up on silence, Commander.", "It is done."]},
	    {id:"nod8", faction:"nod", map:2, side:1, t:"ASH GARDEN", tier:1, navy:0, amb:null, obj:"Crush the GDI outpost seeded\nin the burned villages.",
	     br:["They plant flags in ashes, Brother Commander.", "A GDI outpost has taken root among the villages", "we cleansed, promising the locals protection", "from us. From US.", "Weed the garden.", "", "OBJECTIVE: Destroy the GDI outpost."],
	     db:["The garden is ash again, and the villagers have", "remembered whose peninsula this is.", "GDI's answer is already on the tithe roads."]},
	    {id:"nod9", faction:"nod", map:1, side:0, t:"TITHE ROADS", tier:1, navy:0, amb:"dusk", obj:"Destroy the convoy fort\nchoking our tiberium roads.",
	     br:["A GDI fort now squats on the western tithe road,", "taxing our harvest convoys with checkpoints and", "confiscations.", "The Brotherhood does not pay tolls, Brother.", "", "OBJECTIVE: Level the fort. Reopen the road."],
	     db:["The road is open and the tithe flows.", "Their hunting packs will come next - they always", "do, with lions painted on their doors."]},
	    {id:"nod10", faction:"nod", map:2, side:0, t:"LION HUNT", tier:2, navy:0, amb:null, obj:"Ambush and destroy the GDI\nhunting battalion.",
	     br:["A GDI battalion hunts our patrols in the northern", "hills - fast jeeps, medium armor, good officers.", "They think they are the hunters, Brother.", "Show them the difference between hunting the", "serpent and finding it.", "", "OBJECTIVE: Destroy the battalion's forward base."],
	     db:["The lions are pelts, Brother Commander.", "But their shepherds call a storm: weather flights", "grounded, and a landing fleet massing off the coast."]},
	    {id:"nod11", faction:"nod", map:0, side:1, t:"STORM SHEPHERDS", tier:2, navy:1, amb:"rain", obj:"Destroy the beach camp before\nthe storm lifts.",
	     br:["They land in the storm, thinking rain hides them.", "A GDI shore camp grows on the salt flats, fed by", "a gunboat that shells anything that moves.", "The Temple sees through weather, Brother.", "", "OBJECTIVE: Erase the camp. Sink the escort."],
	     db:["The storm lifted on wreckage and empty boats.", "Their next move is light itself: tower lines", "walling off the temple plain."]},
	    {id:"nod12", faction:"nod", map:3, side:1, t:"BLINDING LIGHT", tier:2, navy:0, amb:null, obj:"Break the guard tower lines\non the temple plain.",
	     br:["GDI walls with light: guard towers in ranks,", "cutting the temple plain in half.", "Flame does not argue with walls, Brother.", "It removes them.", "", "OBJECTIVE: Destroy the tower lines and garrison."],
	     db:["The plain is dark and ours again.", "Kane's work continues at midnight, Brother -", "and you will guard the faith that does it."]},
	    {id:"nod13", faction:"nod", map:4, side:1, t:"MIDNIGHT CREED", tier:2, navy:0, amb:"night", obj:"Destroy the GDI probe before it\nfinds the night shrine.",
	     br:["There is a shrine on the eastern cape where the", "faithful work at night, on things GDI must never", "see. Their reconnaissance in force is two valleys", "away and closing.", "They must not reach the shrine, Brother.", "", "OBJECTIVE: Destroy the GDI recon base tonight."],
	     db:["The probe died in the dark, and the shrine works on.", "GDI's answer is steel: a Mammoth column massing", "in the coastal plain."]},
	    {id:"nod14", faction:"nod", map:1, side:1, t:"STEEL LOCUSTS", tier:3, navy:0, amb:null, obj:"Destroy the Mammoth column\nat its staging ground.",
	     br:["Mammoths, Brother. A column of them, staging to", "sweep our coast like locusts in reverse - eating", "everything green and leaving steel.", "The Temple grants DIVINE FIRE for this hunt.", "Your missile is fueled from this operation onward.", "", "OBJECTIVE: Break the column before it marches."],
	     db:["Locusts burn like anything else.", "Their flag retreats to the water - to a fleet", "anchored in the western shallows."]},
	    {id:"nod15", faction:"nod", map:0, side:0, t:"THE DROWNED FLAG", tier:3, navy:2, amb:"dusk", obj:"Sink the anchored fleet and\nits shore batteries.",
	     br:["The fleet at anchor thinks water is a wall.", "Gunboats, shore batteries, supply barges - the", "spine of every GDI operation on this coast.", "Your own boats will hold the lane. Drown the rest.", "", "OBJECTIVE: Destroy the anchorage. Sink the flag."],
	     db:["The flag is on the seabed with its fleet.", "GDI's ember on the peninsula burns at one last", "firebase - stocked from Gibraltar itself."]},
	    {id:"nod16", faction:"nod", map:2, side:1, t:"EMBERS OF GIBRALTAR", tier:3, navy:0, amb:"rain", obj:"Destroy the Gibraltar firebase\nin the storm.",
	     br:["Everything GDI has left flows through one firebase", "in the northern hills - ammunition, armor, orders,", "all stamped GIBRALTAR.", "Attack under the storm, Brother. Let the thunder", "take the credit.", "", "OBJECTIVE: Burn the firebase to the waterline."],
	     db:["Gibraltar's embers are out.", "Now they grow desperate: a strike group masses", "against the Quiet Temple itself."]},
	    {id:"nod17", faction:"nod", map:3, side:0, t:"THE QUIET TEMPLE", tier:3, navy:0, amb:"night", obj:"Destroy the strike group massing\nagainst the temple.",
	     br:["They finally found the Quiet Temple, Brother -", "and a GDI strike group masses on the plain to", "end it.", "Kane does not run. Neither do you.", "Destroy them in their assembly areas tonight.", "", "OBJECTIVE: Annihilate the strike group's base."],
	     db:["The temple is quiet, and so are they.", "One fortress remains between the Brotherhood", "and the whole peninsula: the Crucible."]},
	    {id:"nod18", faction:"nod", map:4, side:0, t:"CRUCIBLE", tier:4, navy:0, amb:null, obj:"Break the GDI fortress called\nthe Crucible.",
	     br:["They named their fortress the Crucible - tower", "rings, Mammoth guards, and an ion uplink that", "burns the faithful from orbit.", "Kill the uplink, Brother. Then show them what", "actually gets forged in fire.", "", "OBJECTIVE: Destroy the Crucible. All of it."],
	     db:["The Crucible cracked, and what poured out was ours.", "Their last governor signals a 'false dawn' -", "one more landing, one more flag on our beach."]},
	    {id:"nod19", faction:"nod", map:1, side:0, t:"FALSE DAWN", tier:4, navy:1, amb:"dusk", obj:"Throw the final landing\nback into the sea.",
	     br:["One more landing, Brother. Their last.", "A beachhead grows on the western shore at dusk,", "shielded by a gunboat and orbital fire, praying", "for a dawn that is not coming.", "", "OBJECTIVE: Destroy the beachhead and escort."],
	     db:["The dawn was false, and the sea keeps what fell.", "All that remains is their citadel - and the", "will of Kane."]},
	    {id:"nod20", faction:"nod", map:2, side:0, t:"KANE'S WILL", tier:4, navy:0, amb:"night", obj:"Execute Kane's will. Erase the\nlast GDI citadel.",
	     br:["The last GDI citadel on Sarpedon stands in the", "northern hills, armored in everything they have", "left: towers, Mammoths, orbital fire.", "Kane himself watches this operation, Brother.", "You attack at night. You do not stop.", "", "OBJECTIVE: Total destruction. Nothing survives."],
	     db:["It is finished, Brother Commander.", "The peninsula is one, whole, and His."]}
	];
	(function(){
	    for (var i=0;i<OPS.length;i++){
	        var sp = OPS[i];
	        levels.levelDetails[sp.id] = generateOp(sp, specSeed(sp.id));
	        game.campaigns[sp.faction].ids.push(sp.id);
	    }
	    var extraG = [[300,330],[210,260],[470,330],[350,240],[160,210],[250,120],[380,60],[480,60],[560,140],[300,160],[120,260],[200,380],[400,300]];
	    var extraN = [[200,160],[330,300],[240,300],[420,250],[520,320],[150,120],[300,90],[560,220],[480,160],[360,380],[118,200],[250,430],[520,60]];
	    for (var i=0;i<extraG.length;i++){ game.campaigns.gdi.mapPts.push(extraG[i]); }
	    for (var i=0;i<extraN.length;i++){ game.campaigns.nod.mapPts.push(extraN[i]); }
	})();
	
    // Original synthesized soundtrack (generated by tools/gen_audio.py -
    // composed procedurally for this project, no sampled material).
    var music = {
        tracks:{
            menu:{url:'audio/music/silent-dawn-theme.ogg', label:'Silent Dawn Theme'},
            gdi:{url:'audio/music/steel-horizon.ogg', label:'Steel Horizon'},
            nod:{url:'audio/music/serpents-march.ogg', label:'Serpent\'s March'}
        },
        audio:null,
        currentKey:null,
        muted:false,
        play:function(key){
            if (this.currentKey == key || !this.tracks[key]){ return; }
            this.stop();
            this.currentKey = key;
            if (this.muted){ return; }
            try {
                this.audio = new Audio(this.tracks[key].url);
                this.audio.loop = true;
                this.audio.volume = 0.4;
                var p = this.audio.play();
                if (p && p['catch']){ p['catch'](function(){}); }
            } catch(e){}
        },
        stop:function(){
            if (this.audio){ try{ this.audio.pause(); }catch(e){} this.audio = null; }
            this.currentKey = null;
        },
        toggleMute:function(){
            this.muted = !this.muted;
            if (this.muted){
                if (this.audio){ try{ this.audio.pause(); }catch(e){} this.audio=null; }
            } else {
                var k = this.currentKey; this.currentKey = null; this.play(k||'menu');
            }
        },
        label:function(){
            return this.muted ? 'music off (M)' :
                (this.currentKey ? '\u266A ' + this.tracks[this.currentKey].label + ' (M mutes)' : '');
        }
    };
    
    var sounds = {
        sound_list:[],
        loaded:true,
        load:function(name,path){  
            var sound = new Audio('audio/'+path+'/'+name+'.ogg');
            sound.load();
            //alert(sound.src);
            return sound;
        },
        play: function(name,unique){
            var options = this.sound_list[name];
            if (!options || !options.length){ return; }
            try {
                var snd = options.length == 1 ? options[0]
                    : options[Math.floor(options.length*Math.random())];
                var p = snd.play();
                if (p && p['catch']){ p['catch'](function(){}); }
            } catch(e){}
        },
        loadAll:function(){
            this.sound_list['building_in_progress'] = [this.load('building_in_progress','voice')];
            this.sound_list['insufficient_funds'] = [this.load('insufficient_funds','voice')];
            this.sound_list['building'] = [this.load('building','voice')];
            this.sound_list['on_hold'] = [this.load('on_hold','voice')];
            this.sound_list['cancelled'] = [this.load('cancelled','voice')];
            this.sound_list['cannot_deploy_here'] = [this.load('cannot_deploy_here','voice')];
            this.sound_list['new_construction_options'] = [this.load('new_construction_options','voice')];
            this.sound_list['construction_complete'] = [this.load('construction_complete','voice')];
            this.sound_list['not_ready'] = [this.load('not_ready','voice')];
            //this.sound_list['reinforcements_have_arrived'] = [this.load('reinforcements_have_arrived','voice')];
            this.sound_list['low_power'] = [this.load('low_power','voice')];
            this.sound_list['unit_ready'] = [this.load('unit_ready','voice')];
            
            this.sound_list['mission_accomplished'] = [this.load('mission_accomplished','voice')];
            this.sound_list['mission_failure'] = [this.load('mission_failure','voice')];
            
            // superweapon voice alerts (synthesized announcer)
            this.sound_list['ion_cannon_ready'] = [this.load('ion_cannon_ready','voice')];
            this.sound_list['nuclear_weapon_available'] = [this.load('nuclear_weapon_available','voice')];
            this.sound_list['nuclear_launch_detected'] = [this.load('nuclear_launch_detected','voice')];
            this.sound_list['ion_strike_detected'] = [this.load('ion_strike_detected','voice')];
            
            // synthesized battle effects
            this.sound_list['explosion_small'] = [this.load('explosion-small','sounds')];
            this.sound_list['explosion_big'] = [this.load('explosion-big','sounds')];
            this.sound_list['explosion_huge'] = [this.load('explosion-huge','sounds')];
            this.sound_list['ion_blast'] = [this.load('ion-blast','sounds')];
            this.sound_list['nuke_siren'] = [this.load('nuke-siren','sounds')];
            this.sound_list['laser'] = [this.load('laser','sounds')];
            this.sound_list['rotor'] = [this.load('rotor','sounds')];
            this.sound_list['airstrike_ready'] = [this.load('airstrike_ready','voice')];
            
            this.sound_list['construction'] = [this.load('construction','sounds')];
            this.sound_list['sell'] = [this.load('sell','sounds')];
            this.sound_list['button'] = [this.load('button','sounds')];
            this.sound_list['reinforcements_have_arrived'] = [this.load('reinforcements_have_arrived','voice')];
            //this.sound_list['clock'] = [this.load('clock','sounds')];
            
            this.sound_list['machine_gun'] = [this.load('machine_gun-0','sounds'),this.load('machine_gun-1','sounds')];
            this.sound_list['tank_fire'] = [this.load('tank-fire-0','sounds'),this.load('tank-fire-1','sounds'),this.load('tank-fire-2','sounds'),this.load('tank-fire-3','sounds')];
            //this.sound_list['tank_fire'] = [this.load('tank-fire-0','sounds')];
            this.sound_list['vehicle_select'] = [this.load('ready_and_waiting','talk'),this.load('vehicle_reporting','talk'),this.load('awaiting_orders','talk')];
            this.sound_list['vehicle_move'] = [this.load('affirmative','talk'),this.load('moving_out','talk'),this.load('acknowledged','talk'),this.load('over_and_out','talk')];            
            
            this.sound_list['infantry_select'] = [this.load('reporting','talk'),this.load('unit_reporting','talk'),this.load('awaiting_orders','talk')];
            this.sound_list['infantry_move'] = [this.load('affirmative','talk'),this.load('yes_sir','talk'),this.load('acknowledged','talk'),this.load('right_away','talk')];
        }
    }
	
	// common functions used by all objects
	
    function preloadImage(imgUrl,callbackFunction){
	    var loadee = this;
	    this.loaded = false;
	    var image = new Image();
	    image.src = 'images/'+imgUrl;
	    this.preloadCount++;
	    $(image).bind('load',function() {
	        loadee.loadedCount++;
	        if (loadee.loadedCount == loadee.preloadCount){
	            loadee.loaded=true;
	        }
	        if (callbackFunction){
	            callbackFunction();
	        }
	    });
	    return image;
	}
	
	function loadImageArray(imgName, count, extn){
	    if(!extn){
	        extn = '.png';
	    }
	    var imageArray = [];
	    for (var i=0; i < count; i++) {
	        imageArray.push(this.preloadImage(imgName+'-'+(i<10?'0':'')+i+extn));
	    };
        return imageArray;
	}	
	
	function getLife(){
	    var life = this.health/this.hitPoints;
        if(life > 0.7){
            this.life = "healthy";
        } else if (life>0.4){
            this.life = "damaged";        
        } else {
            this.life = "ultra-damaged";
        }
	}
	
    function drawSelection(){
        if (this.selected){
            context.strokeStyle = 'white';
            //context.strokeWidth = 4;
            
            var selectBarSize = 5;

            var x = this.x*game.gridSize+game.viewportAdjustX + this.pixelOffsetX;
	        var y = this.y*game.gridSize+game.viewportAdjustY + this.pixelOffsetY;

            var x1 = x+this.pixelLeft;
            var y1 = y+this.pixelTop;
            var x2 = x1+this.pixelWidth;
            var y2 = y1+this.pixelHeight;

            
            // First draw the white bracket
            context.beginPath();
           //alert(x1);
            context.moveTo(x1,y1+selectBarSize);
            context.lineTo(x1,y1);
            context.lineTo(x1+selectBarSize,y1);

            context.moveTo(x2-selectBarSize,y1);
            context.lineTo(x2,y1);
            context.lineTo(x2,y1+selectBarSize);

            context.moveTo(x2,y2-selectBarSize);
	        context.lineTo(x2,y2);
	        context.lineTo(x2-selectBarSize,y2);

            context.moveTo(x1+selectBarSize,y2);
	        context.lineTo(x1,y2);
            context.lineTo(x1,y2-selectBarSize);    	        
            
            context.stroke();

            // Now draw the health bar
            this.getLife();     
   
            context.beginPath();
            context.rect(x1,y1-selectBarSize-2,this.pixelWidth*this.health/this.hitPoints,selectBarSize);
            if (this.life == 'healthy') { 
                context.fillStyle = 'lightgreen';
            } else if (this.life == 'damaged') { 
                context.fillStyle = 'yellow';
            } else {
                context.fillStyle = 'red';
            }
            context.fill();
            context.beginPath();
            context.strokeStyle = 'black';
            context.rect(x1,y1-selectBarSize-2,this.pixelWidth,selectBarSize);
            context.stroke();
            
            if(this.primaryBuilding){
               context.drawImage(sidebar.primaryBuildingImage,(x1+x2 -sidebar.primaryBuildingImage.width)/2 ,y2-sidebar.primaryBuildingImage.height);
            }
        }
        
    }
    
    function underPoint(x,y){
        var xo = this.x*game.gridSize + this.pixelOffsetX;
        var yo = this.y*game.gridSize + this.pixelOffsetY;

        var x1 = xo+this.pixelLeft;
        var y1 = yo+this.pixelTop;
        var x2 = x1+this.pixelWidth;
        var y2 = y1+this.pixelHeight;
        //

        if (x>= x1 && x<=x2 && y>= y1 && y <= y2){
            return true;
            
        }
        return false;
    }
    
    
    function findRefineryInRange(hero){
        if(!hero){
            hero = this;
        }
        var currentDistance;
        var currentRefinery;
        for (var i=0; i < game.buildings.length; i++) {
            var building = game.buildings[i];
            if (building.name == 'refinery' && building.team == hero.team){
                var distance = Math.pow(building.x-hero.x,2)+Math.pow(building.y-hero.y,2);
                if (!currentDistance || (currentDistance > distance)){
                    currentRefinery = building;
                    currentDistance = distance;
                }                
            }
        };
        return currentRefinery;
    }
    
    function findTiberiumInRange(hero){
        if(!hero){
            hero = this;
        }
        var currentDistance;
        var currentOverlay;
        for (var i=0; i < game.overlay.length; i++) {
            var overlay = game.overlay[i];
            if (overlay.name == 'tiberium' & overlay.stage>0 && !fog.isOver(overlay.x*game.gridSize,overlay.y*game.gridSize)){
                var distance = Math.pow(overlay.x-hero.x,2)+Math.pow(overlay.y-hero.y,2);
                if (!currentDistance || (currentDistance > distance)){
                    currentOverlay = overlay;
                    currentDistance = distance;
                }                
            }
        };
        return currentOverlay;
    }
    
    function findEnemiesInRange(hero,increment){
       if (!increment)
            increment = 0;
       var enemies = [];
       if(!hero){
           hero = this;
       }
       
       for (var i = game.units.length - 1; i >= 0; i--){
           var test = game.units[i];
	        if(test.team != hero.team && Math.pow(test.x-hero.x,2) + Math.pow(test.y-hero.y,2) <= Math.pow(hero.sight+increment,2)){
               enemies.push(test);
               //alert(hero.name + ':' +hero.x + ',' + hero.y+ ' too close to ' + test.name + ':' +test.x + ',' + test.y)      
	        }
	    };
        for (var i = game.buildings.length - 1; i >= 0; i--){
            var test = game.buildings[i];
 	        if(test.team != hero.team && Math.pow(test.x+test.gridWidth/2-hero.x,2) + Math.pow(test.y+test.gridHeight/2-hero.y,2) <= Math.pow(hero.sight+increment,2)){
                enemies.push(test);      
 	        }
 	    };
        for (var i = game.turrets.length - 1; i >= 0; i--){
            var test = game.turrets[i];
            
 	        if(test.team != hero.team && Math.pow(test.x+test.gridWidth/2-hero.x,2) + Math.pow(test.y+test.gridHeight/2-hero.y,2) <= Math.pow(hero.sight+increment,2)){
                enemies.push(test);    
 	        }
 	    };	 
 	    return enemies;   
    }
    
    function findPath(start,end,isHeroTeam) {
        var g = isHeroTeam? game.heroObstructionGrid:game.obstructionGrid;
        // hack to find path to buildings
        try {
            g[end[1]][end[0]] = 0;
            g[start[1]][start[0]];
       //alert(end.y)
        } catch (err){
            return [{x:start[0],y:start[1]},{x:end[0],y:end[1]}];
        }
        
        var path = AStar(g,start,end,'Euclidean'); 
        shortenPath(path,g);
        if (path.length>1 && game.debugMode){
            for(k=0;k<path.length;k++){
                //game.highlightGrid(path[k].x,path[k].y,1,1,'rgba(100,100,100,0.3)');
                context.beginPath();
                context.fillStyle='rgba(150,50,100,0.5)';
                context.arc((path[k].x+0.5)*game.gridSize+game.viewportAdjustX,(path[k].y+0.5)*game.gridSize+game.viewportAdjustY,5,0,2*Math.PI);
                context.fill();
            }                        
        }
        return path;
    }
    

    var fog = {
        fogCanvas : document.createElement('canvas'),
        isOver:function(x,y){
            if (!game.currentLevel || !game.currentLevel.mapImage){ return true; }
            var currentMap = game.currentLevel.mapImage;    
            
            var pixel = this.fogContext.getImageData(x*this.canvasWidth/currentMap.width,y*this.canvasHeight/currentMap.height,1,1).data;
            //alert("fog "+x+","+y+" "+pixel[0]+" "+pixel[1]+" "+pixel[2]+" "+pixel[3]);
            return (pixel[3] == 255);
        },
        canvasWidth:128,
        canvasHeight:128,
        init: function(){
            this.fogContext = this.fogCanvas.getContext('2d'),
            this.fogContext.fillStyle = 'rgba(0,0,0,1)';
    	    this.fogContext.fillRect(0,0,this.canvasWidth,this.canvasHeight);
    	
        },
        draw:function(){
            var fogCanvas = this.fogCanvas;
            var fogContext = this.fogContext;
            var currentMap = game.currentLevel.mapImage;
            // Engine v2: reveal arcs update once per logic tick; the blit is every frame
            if (game.step){
    	fogContext.save();
            
            fogContext.scale(this.canvasWidth/currentMap.width,this.canvasHeight/currentMap.height);
    	
            fogContext.fillStyle = 'rgba(200,200,200,1)';
            
    	    for (var i = game.units.length - 1; i >= 0; i--){
    	        var unit = game.units[i];
    	        if (unit.team == game.currentLevel.team || unit.bulletFiring){
    	            fogContext.beginPath();    
    	            fogContext.globalCompositeOperation = "destination-out";
    	            fogContext.arc((Math.floor(unit.x)+0.5)*game.gridSize,(Math.floor(unit.y)+0.5)*game.gridSize,
    	            //fogContext.arc(((unit.x)+0.5)*game.gridSize,((unit.y)+0.5)*game.gridSize,
    	            (unit.sight+0.5)*game.gridSize,0,2*Math.PI,false);
                    //fogContext.globalAlpha = 0.2;
                    fogContext.fill()
                }
    	    };
    	    for (var i = game.buildings.length - 1; i >= 0; i--){
    	        
    	        var build = game.buildings[i];

    	        if (build.team == game.currentLevel.team){
    	            fogContext.beginPath();
        	        fogContext.globalCompositeOperation = "destination-out";
    	            fogContext.arc(
    	                (Math.floor(build.x))*game.gridSize + build.pixelWidth/2,
    	                (Math.floor(build.y))*game.gridSize +build.pixelHeight/2,
    	            build.sight*game.gridSize,0,2*Math.PI,false);               
        	        fogContext.fill()
    	        }   
    	    };
    	    
    	    for (var i = game.turrets.length - 1; i >= 0; i--){
    	        
    	        var turret = game.turrets[i];

    	        if (turret.team == game.currentLevel.team || turret.bulletFiring){
    	            fogContext.beginPath();
        	        fogContext.globalCompositeOperation = "destination-out";
    	            fogContext.arc(
    	                (Math.floor(turret.x))*game.gridSize + turret.pixelWidth/2,
    	                (Math.floor(turret.y))*game.gridSize +turret.pixelHeight/2,
    	            turret.sight*game.gridSize,0,2*Math.PI,false);               
        	        fogContext.fill()
    	        }   
    	    };
    	    
    fogContext.restore();
    }
    context.drawImage(this.fogCanvas,0+game.viewportX*this.canvasWidth/currentMap.width,0+game.viewportY*this.canvasHeight/currentMap.height,
        game.viewportWidth*this.canvasWidth/currentMap.width,game.viewportHeight*this.canvasHeight/currentMap.height,
        game.viewportLeft,game.viewportTop,game.viewportWidth,game.viewportHeight)
    }
            
    }
        
    var spriteCanvas = document.createElement('canvas');
    var spriteContext = spriteCanvas.getContext('2d');
	
	function angleDiff(angle1,angle2,base){
	    angle1 = Math.floor(angle1);
	    angle2 = Math.floor(angle2)
        if (angle1>=base/2){
            angle1 = angle1-base;
        }
        if (angle2>=base/2){
            angle2 = angle2-base
        }
        diff = angle2-angle1; 
        if (diff<-base/2){
            diff += base;
        }
        if (diff>base/2){
            diff -= base;
        }
	    return diff;
	}	
	
	function addAngle(angle,increment,base){
	    angle = Math.round(angle)+increment;
	    if (angle>base-1){
	        angle -= base;
	    }
	    if (angle<0){
	        angle+=base;
	    }
	    return angle;
	}
	function findAngle(object,unit,base){
	    if(!base){
	        base = 32;
	    }
	    
	    if(!unit){
	        unit = this;
	    }
	    
	    var dy = object.y - unit.y;
        var dx = object.x - unit.x;
        if (unit.type == 'turret'){
            dy = dy - 0.5;
            dx = dx - 0.5;
        }
        var angle = base/2+Math.round(Math.atan2(dx,dy)*base/(2*Math.PI));
        
        if (angle<0){
            angle += base;
        }
        if (angle>=base){
            angle -= base;
        }
        return angle;
	}
	

	function shortenPath (path,grid) {
	    //alert(1);
	    //return;
	    var nextCellVisible = true;
	    var start = path[0];
	    //alert(0)
	    while(nextCellVisible && path.length>2){
	        //alert(0.5)
	        var next = path[2];
	        if(Math.abs(next.y-start.y) > Math.abs(next.x-start.x)){
	            //along y

	            var slope = (next.x-start.x)/(next.y-start.y);
	            var deltaY = 0.4 * (next.y-start.y)/Math.abs((next.y-start.y));
	            var y = deltaY;
	            var test = {x:start.x+y*slope,y:start.y+y}
	            while (nextCellVisible && Math.abs(test.y - next.y) >0.3){
	                //alert(test.y)

                    if(grid[Math.floor(test.y)][Math.floor(test.x)]>0){
                        nextCellVisible = false;
                    }
                    y += deltaY;
                    test = {x:start.x+y*slope,y:start.y+y};
	            }
	            //nextCellVisible = false;
	        } else {
	            //alert(2);
	            var slope =(next.y-start.y)/(next.x-start.x);
	            var deltaX = 0.4 * (next.x-start.x)/Math.abs(next.x-start.x) ;
	            var x = deltaX;
	            var test = {x:start.x+x,y:start.y+slope*x}
	            while (nextCellVisible && Math.abs(test.x - next.x) >= 0.3){
                    if(grid[Math.floor(test.y)][Math.floor(test.x)]>0){
                        nextCellVisible = false;
                    }
                    x += deltaX;
                    test = {x:start.x+x,y:start.y+slope*x};
	            }
	            //along x
	            //nextCellVisible = false;
	        }
	        if (nextCellVisible){
	            path.splice(1,1);

	            //alert(path.length)
	        }
	    }
	    
	    

        
        
        
        
	}
	var AStar = (function () {

        /**
         * A* (A-Star) algorithm for a path finder
         * @author  Andrea Giammarchi
         * @license Mit Style License
         */

        function diagonalSuccessors($N, $S, $E, $W, N, S, E, W, grid, rows, cols, result, i) {
            if($N) {
                $E && !grid[N][E] && (result[i++] = {x:E, y:N});
                $W && !grid[N][W] && (result[i++] = {x:W, y:N});
            }
            if($S){
                $E && !grid[S][E] && (result[i++] = {x:E, y:S});
                $W && !grid[S][W] && (result[i++] = {x:W, y:S});
            }
            return result;
        }

        function diagonalSuccessorsFree($N, $S, $E, $W, N, S, E, W, grid, rows, cols, result, i) {
            $N = N > -1;
            $S = S < rows;
            $E = E < cols;
            $W = W > -1;
            if($E) {
                $N && !grid[N][E] && (result[i++] = {x:E, y:N});
                $S && !grid[S][E] && (result[i++] = {x:E, y:S});
            }
            if($W) {
                $N && !grid[N][W] && (result[i++] = {x:W, y:N});
                $S && !grid[S][W] && (result[i++] = {x:W, y:S});
            }
            return result;
        }

        function nothingToDo($N, $S, $E, $W, N, S, E, W, grid, rows, cols, result, i) {
            return result;
        }

        function successors(find, x, y, grid, rows, cols){
            var
                N = y - 1,
                S = y + 1,
                E = x + 1,
                W = x - 1,
                $N = N > -1 && !grid[N][x],
                $S = S < rows && !grid[S][x],
                $E = E < cols && !grid[y][E],
                $W = W > -1 && !grid[y][W],
                result = [],
                i = 0
            ;
            $N && (result[i++] = {x:x, y:N});
            $E && (result[i++] = {x:E, y:y});
            $S && (result[i++] = {x:x, y:S});
            $W && (result[i++] = {x:W, y:y});
            return find($N, $S, $E, $W, N, S, E, W, grid, rows, cols, result, i);
        }

        function diagonal(start, end, f1, f2) {
            return f2(f1(start.x - end.x), f1(start.y - end.y));
        }

        function euclidean(start, end, f1, f2) {
            var
                x = start.x - end.x,
                y = start.y - end.y
            ;
            return f2(x * x + y * y);
        }

        function manhattan(start, end, f1, f2) {
            return f1(start.x - end.x) + f1(start.y - end.y);
        }

        function AStar(grid, start, end, f) {
            var
                cols = grid[0].length,
                rows = grid.length,
                limit = cols * rows,
                f1 = Math.abs,
                f2 = Math.max,
                list = {},
                result = [],
                open = [{x:start[0], y:start[1], f:0, g:0, v:start[0]+start[1]*cols}],
                length = 1,
                adj, distance, find, i, j, max, min, current, next
            ;
            end = {x:end[0], y:end[1], v:end[0]+end[1]*cols};
            switch (f) {
                case "Diagonal":
                    find = diagonalSuccessors;
                case "DiagonalFree":
                    distance = diagonal;
                    break;
                case "Euclidean":
                    find = diagonalSuccessors;
                case "EuclideanFree":
                    f2 = Math.sqrt;
                    distance = euclidean;
                    break;
                default:
                    distance = manhattan;
                    find = nothingToDo;
                    break;
            }
            find || (find = diagonalSuccessorsFree);
            do {
                max = limit;
                min = 0;
                for(i = 0; i < length; ++i) {
                    if((f = open[i].f) < max) {
                        max = f;
                        min = i;
                    }
                };
                current = open.splice(min, 1)[0];
                if (current.v != end.v) {
                    --length;
                    next = successors(find, current.x, current.y, grid, rows, cols);
                    for(i = 0, j = next.length; i < j; ++i){
                        (adj = next[i]).p = current;
                        adj.f = adj.g = 0;
                        adj.v = adj.x + adj.y * cols;
                        if(!(adj.v in list)){
                            adj.f = (adj.g = current.g + distance(adj, current, f1, f2)) + distance(adj, end, f1, f2);
                            open[length++] = adj;
                            list[adj.v] = 1;
                        }
                    }
                } else {
                    i = length = 0;
                    do {
                        result[i++] = {x:current.x, y:current.y};
                    } while (current = current.p);
                    result.reverse();
                }
            } while (length);
            return result;
        }

        return AStar;

    }());
	
	Array.prototype.remove = function(e) {
        var t, _ref;
        if ((t = this.indexOf(e)) > -1) {
            return ([].splice.apply(this, [t, t - t + 1].concat(_ref = [])), _ref);
        }
    };
    
    
	// debug probe: exposes internals for test harnesses (harmless in normal play)
	window.__probe = { g: game, s: sidebar, v: vehicles, m: mouse, sh: ships, seed: function(s){ rngState = s >>> 0; } };

	// begin the game
    game.start();
    $('#debugger').toggle();
    
    $('#debug_mode').bind('change',function() {
        game.debugMode = !game.debugMode;
        $('#debugger').toggle();
    });
});
